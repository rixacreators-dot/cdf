import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getStorageAdapter, getStorageAdapterFor } from '@/features/storage';
import { verifyUploadToken } from '@/features/storage/upload-tokens';
import {
  inspectGlb,
  inspectGltfJson,
  inspectImage,
  inspectJsonDocument,
} from '@/features/storage/file-inspection';
import { buildStudentObjectKey, studentKeyPrefix } from '@/features/storage/object-keys';
import { UPLOAD_PURPOSES } from '@/features/designs/upload-purposes';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const ACTIVE_JOB_STATUSES = ['QUEUED', 'RUNNING', 'FINALIZING'];

export function assetUrl(assetId, { download = false } = {}) {
  if (!assetId) return null;
  return `/api/assets/${assetId}${download ? '?download=1' : ''}`;
}

/**
 * Loads a design only if it belongs to the given student. Returns null for
 * both "missing" and "someone else's", so IDs cannot be probed.
 */
export async function getOwnedDesign(studentId, designId, args = {}) {
  if (typeof designId !== 'string' || designId.length > 64) return null;
  return prisma.design.findFirst({
    where: { id: designId, studentId },
    ...args,
  });
}

export async function requireOwnedDesign(studentId, designId, args) {
  const design = await getOwnedDesign(studentId, designId, args);
  if (!design) throw new HttpError(404, 'Design not found.');
  return design;
}

export async function requireOwnedVersion(designId, versionId, extraWhere = {}) {
  if (typeof versionId !== 'string') throw new HttpError(400, 'A version is required.');
  const version = await prisma.designVersion.findFirst({
    where: { id: versionId, designId, ...extraWhere },
    include: { asset: true },
  });
  if (!version) throw new HttpError(404, 'Version not found for this design.');
  return version;
}

/**
 * Completes a browser upload: verifies the signed token, checks the object
 * really exists with the declared size, validates its bytes, and returns the
 * metadata to record. Invalid objects are deleted immediately.
 */
export async function verifyCompletedUpload({ user, uploadToken, expectedPurposes }) {
  const token = verifyUploadToken(uploadToken);
  if (!token || token.userId !== user.id) {
    throw new HttpError(400, 'The upload session is invalid or has expired. Please upload the file again.');
  }
  if (!token.key.startsWith(studentKeyPrefix(user.id))) {
    throw new HttpError(403, 'Upload key does not belong to this account.');
  }
  if (expectedPurposes && !expectedPurposes.includes(token.purpose)) {
    throw new HttpError(400, 'This upload cannot be used here.');
  }
  const alreadyUsed = await prisma.designAsset.findUnique({
    where: { objectKey: token.key },
    select: { id: true },
  });
  if (alreadyUsed) {
    throw new HttpError(409, 'This upload has already been used.');
  }
  const purpose = UPLOAD_PURPOSES[token.purpose];
  const storage = getStorageAdapterFor(token.provider);
  const head = await storage.headObject(token.key);
  if (!head) {
    throw new HttpError(400, 'The uploaded file was not received. Please try again.');
  }
  if (head.size > purpose.maxBytes || head.size !== token.size) {
    await storage.deleteObject(token.key);
    throw new HttpError(400, 'The uploaded file size does not match the upload request.');
  }
  const buffer = await storage.getObject(token.key);
  let details;
  try {
    if (purpose.kind === 'json') {
      details = inspectJsonDocument(buffer);
    } else if (purpose.kind === 'glb') {
      const isBinaryGlb =
        buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'glTF';
      const geometry = isBinaryGlb ? inspectGlb(buffer) : inspectGltfJson(buffer);
      details = {
        mimeType: isBinaryGlb ? 'model/gltf-binary' : 'model/gltf+json',
        geometry,
      };
    } else {
      details = inspectImage(buffer);
      if (!purpose.mimeTypes.includes(details.mimeType)) {
        throw new Error('This file type is not allowed here.');
      }
    }
  } catch (error) {
    await storage.deleteObject(token.key);
    throw new HttpError(400, error.message);
  }
  return {
    purpose: token.purpose,
    storageProvider: token.provider,
    objectKey: token.key,
    fileName: token.fileName,
    mimeType: details.mimeType,
    fileSize: head.size,
    width: details.width ?? null,
    height: details.height ?? null,
    geometry: details.geometry ?? null,
    storageMetadata: head.storageMetadata ?? null,
    buffer,
  };
}

/**
 * Stores bytes produced on the server (AI output, duplicates) through the
 * active storage adapter and records a DesignAsset row.
 */
export async function storeGeneratedAsset({
  ownerId,
  designId,
  assetType,
  buffer,
  mimeType,
  fileName,
  width = null,
  height = null,
  metadata = null,
  folder,
}) {
  const storage = getStorageAdapter();
  const key = buildStudentObjectKey({
    userId: ownerId,
    folder: folder || (designId ? `designs/${designId}` : 'fabrics'),
    mimeType,
  });
  const putResult = await storage.putObject(key, buffer, {
    contentType: mimeType,
    metadata: { owner: ownerId, assetType },
  });
  const combinedMetadata =
    metadata || putResult?.storageMetadata
      ? {
          ...(metadata || {}),
          ...(putResult?.storageMetadata ? { storage: putResult.storageMetadata } : {}),
        }
      : undefined;
  try {
    return await prisma.designAsset.create({
      data: {
        designId,
        ownerId,
        assetType,
        storageProvider: storage.provider,
        objectKey: key,
        fileName,
        mimeType,
        fileSize: buffer.length,
        width,
        height,
        metadata: combinedMetadata,
      },
    });
  } catch (error) {
    await storage.deleteObject(key).catch(() => {});
    throw error;
  }
}

export async function readAssetBuffer(asset) {
  const storage = getStorageAdapterFor(asset.storageProvider);
  const buffer = await storage.getObject(asset.objectKey);
  if (!buffer) throw new HttpError(404, 'The stored file is missing.');
  return buffer;
}

/**
 * Creates the next version number for a design. Retries if two writers race
 * for the same number (unique constraint on designId + versionNumber).
 */
export async function createDesignVersion(data, { attempts = 3 } = {}) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const last = await prisma.designVersion.findFirst({
      where: { designId: data.designId },
      orderBy: { versionNumber: 'desc' },
      select: { versionNumber: true },
    });
    try {
      return await prisma.designVersion.create({
        data: { ...data, versionNumber: (last?.versionNumber || 0) + 1 },
      });
    } catch (error) {
      const isRace =
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
      if (!isRace || attempt === attempts - 1) throw error;
    }
  }
  return null;
}

export async function nextStageLabel(designId, stage) {
  const count = await prisma.designVersion.count({ where: { designId, stage } });
  const prefix = stage === 'THREE_D' ? '3D' : stage === 'TWO_D' ? '2D' : 'Original';
  return `${prefix} Version ${count + 1}`;
}

/**
 * PROCESSING while any job is active; COMPLETED once a 3D version exists;
 * otherwise DRAFT.
 */
export async function recomputeDesignStatus(designId) {
  const [activeJobs, threeD] = await Promise.all([
    prisma.processingJob.count({
      where: { designId, status: { in: ACTIVE_JOB_STATUSES } },
    }),
    prisma.designVersion.count({ where: { designId, stage: 'THREE_D' } }),
  ]);
  const status = activeJobs > 0 ? 'PROCESSING' : threeD > 0 ? 'COMPLETED' : 'DRAFT';
  await prisma.design.update({ where: { id: designId }, data: { status } });
  return status;
}

/**
 * Permanently deletes a design: storage objects first, then the database
 * rows (cascade). Returns the number of objects removed.
 */
export async function deleteDesignCompletely(studentId, designId) {
  const design = await requireOwnedDesign(studentId, designId, {
    include: { assets: true },
  });
  let removed = 0;
  for (const asset of design.assets) {
    try {
      const storage = getStorageAdapterFor(asset.storageProvider);
      await storage.deleteObject(asset.objectKey);
      removed += 1;
    } catch (error) {
      // Log without secrets; continue so the student can still delete.
      console.error('[RIXA] Failed to delete stored object', {
        assetId: asset.id,
        reason: error.message,
      });
    }
  }
  await prisma.design.delete({ where: { id: design.id } });
  return removed;
}

/**
 * Duplicates a design: copies the original upload and the latest version's
 * files into a new, independent design (so deleting one never breaks the other).
 */
export async function duplicateDesign(studentId, designId) {
  const design = await requireOwnedDesign(studentId, designId, {
    include: {
      originalAsset: true,
      versions: {
        orderBy: { versionNumber: 'desc' },
        include: { asset: true },
        take: 1,
      },
    },
  });

  const copy = await prisma.design.create({
    data: {
      studentId,
      name: `${design.name} (Copy)`.slice(0, 120),
      description: design.description,
      currentStage: 'UPLOADED',
    },
  });

  async function copyAsset(asset) {
    const buffer = await readAssetBuffer(asset);
    return storeGeneratedAsset({
      ownerId: studentId,
      designId: copy.id,
      assetType: asset.assetType,
      buffer,
      mimeType: asset.mimeType,
      fileName: asset.fileName,
      width: asset.width,
      height: asset.height,
      metadata: { ...(asset.metadata || {}), duplicatedFromAssetId: asset.id },
    });
  }

  try {
    if (design.originalAsset) {
      const original = await copyAsset(design.originalAsset);
      await prisma.design.update({
        where: { id: copy.id },
        data: { originalAssetId: original.id },
      });
      await createDesignVersion({
        designId: copy.id,
        stage: 'ORIGINAL',
        versionLabel: 'Original Upload',
        assetId: original.id,
        editDescription: `Duplicated from "${design.name}".`,
      });
    }
    const latest = design.versions[0];
    if (latest && latest.stage !== 'ORIGINAL' && latest.asset) {
      const latestCopy = await copyAsset(latest.asset);
      await createDesignVersion({
        designId: copy.id,
        stage: latest.stage,
        versionLabel: `${latest.versionLabel} (copied)`,
        assetId: latestCopy.id,
        isAiGenerated: latest.isAiGenerated,
        editDescription: `Copied from version ${latest.versionNumber} of "${design.name}".`,
        generationMetadata: latest.generationMetadata ?? undefined,
      });
      await prisma.design.update({
        where: { id: copy.id },
        data: {
          currentStage: latest.stage === 'THREE_D' ? 'THREE_D_GENERATED' : 'TWO_D_EDITING',
          status: latest.stage === 'THREE_D' ? 'COMPLETED' : 'DRAFT',
        },
      });
    }
  } catch (error) {
    await deleteDesignCompletely(studentId, copy.id).catch(() => {});
    throw error;
  }
  return copy;
}

const STAGE_LABELS = {
  UPLOADED: 'Original uploaded',
  TWO_D_GENERATED: '2D generated',
  TWO_D_EDITING: '2D editing',
  TWO_D_APPROVED: '2D approved',
  THREE_D_GENERATED: '3D generated',
  THREE_D_EDITING: '3D editing',
};

export function stageLabel(stage) {
  return STAGE_LABELS[stage] || stage;
}

/**
 * Portfolio cards for the My Designs page.
 */
export async function listStudentDesignCards(studentId) {
  const designs = await prisma.design.findMany({
    where: { studentId },
    orderBy: { updatedAt: 'desc' },
    include: {
      versions: {
        orderBy: { versionNumber: 'desc' },
        select: {
          id: true,
          versionNumber: true,
          stage: true,
          versionLabel: true,
          assetId: true,
          asset: { select: { mimeType: true } },
          createdAt: true,
        },
      },
      jobs: {
        where: { status: { in: ACTIVE_JOB_STATUSES } },
        select: { id: true, jobType: true, status: true },
      },
    },
  });

  return designs.map((design) => {
    const imageVersion = design.versions.find((v) =>
      v.asset?.mimeType?.startsWith('image/')
    );
    return {
      id: design.id,
      name: design.name,
      description: design.description,
      status: design.status,
      currentStage: design.currentStage,
      stageLabel: stageLabel(design.currentStage),
      createdAt: design.createdAt.toISOString(),
      updatedAt: design.updatedAt.toISOString(),
      thumbnailUrl: assetUrl(imageVersion?.assetId || design.originalAssetId),
      versionCount: design.versions.length,
      has3d: design.versions.some((v) => v.stage === 'THREE_D'),
      activeJobs: design.jobs.length,
      versions: design.versions.map((v) => ({
        id: v.id,
        versionNumber: v.versionNumber,
        stage: v.stage,
        versionLabel: v.versionLabel,
        createdAt: v.createdAt.toISOString(),
      })),
    };
  });
}

function serializeAsset(asset) {
  if (!asset) return null;
  return {
    id: asset.id,
    assetType: asset.assetType,
    mimeType: asset.mimeType,
    fileName: asset.fileName,
    fileSize: asset.fileSize,
    width: asset.width,
    height: asset.height,
    url: assetUrl(asset.id),
    downloadUrl: assetUrl(asset.id, { download: true }),
    metadata: asset.metadata || null,
  };
}

function serializeJob(job) {
  return {
    id: job.id,
    jobType: job.jobType,
    provider: job.provider,
    status: job.status,
    progress: job.progress,
    sourceVersionId: job.sourceVersionId,
    resultVersionId: job.resultVersionId,
    errorMessage: job.errorMessage,
    createdAt: job.createdAt.toISOString(),
    completedAt: job.completedAt?.toISOString() || null,
    inputMetadata: job.inputMetadata || null,
  };
}

/**
 * Full workspace payload for one design (owner-checked by the caller).
 */
export async function getDesignWorkspace(studentId, designId) {
  const design = await getOwnedDesign(studentId, designId, {
    include: {
      originalAsset: true,
      versions: {
        orderBy: { versionNumber: 'asc' },
        include: {
          asset: true,
          editorAsset: true,
          materialAssignments: {
            orderBy: { createdAt: 'desc' },
            include: { fabricMaterial: { select: { id: true, name: true } } },
          },
        },
      },
      jobs: { orderBy: { createdAt: 'desc' }, take: 25 },
    },
  });
  if (!design) return null;

  return {
    id: design.id,
    name: design.name,
    description: design.description,
    status: design.status,
    currentStage: design.currentStage,
    stageLabel: stageLabel(design.currentStage),
    approvedVersionId: design.approvedVersionId,
    trainingConsent: design.trainingConsent,
    trainingConsentAt: design.trainingConsentAt?.toISOString() || null,
    createdAt: design.createdAt.toISOString(),
    updatedAt: design.updatedAt.toISOString(),
    originalAsset: serializeAsset(design.originalAsset),
    versions: design.versions.map((v) => ({
      id: v.id,
      versionNumber: v.versionNumber,
      stage: v.stage,
      versionLabel: v.versionLabel,
      sourceVersionId: v.sourceVersionId,
      editDescription: v.editDescription,
      isAiGenerated: v.isAiGenerated,
      generationMetadata: v.generationMetadata || null,
      createdAt: v.createdAt.toISOString(),
      asset: serializeAsset(v.asset),
      editorAsset: serializeAsset(v.editorAsset),
      materialAssignment: v.materialAssignments[0]
        ? {
            id: v.materialAssignments[0].id,
            fabricMaterialId: v.materialAssignments[0].fabricMaterialId,
            fabricName: v.materialAssignments[0].fabricMaterial?.name || null,
            textureAssetId: v.materialAssignments[0].assetId,
            materialProperties: v.materialAssignments[0].materialProperties,
          }
        : null,
    })),
    jobs: design.jobs.map(serializeJob),
  };
}

export { serializeJob, serializeAsset };
