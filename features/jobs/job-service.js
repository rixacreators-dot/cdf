import { createHash } from 'node:crypto';
import { after } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getImageProvider, getModelProvider } from '@/features/ai/registry';
import {
  buildFabricTexturePrompt,
  buildImageEditPrompt,
  buildSketchTo2dPrompt,
} from '@/features/ai/garment-prompts';
import { inspectGlb, inspectImage } from '@/features/storage/file-inspection';
import {
  ACTIVE_JOB_STATUSES,
  HttpError,
  createDesignVersion,
  nextStageLabel,
  readAssetBuffer,
  recomputeDesignStatus,
  storeGeneratedAsset,
} from '@/features/designs/design-service';

const IMAGE_JOB_TYPES = ['SKETCH_TO_2D', 'EDIT_2D', 'FABRIC_TEXTURE'];
const MODEL_JOB_TYPES = ['GENERATE_3D', 'RETEXTURE_3D'];

// Per-student limits, enforced from PostgreSQL so they hold across
// serverless instances.
const LIMITS = {
  image: { perHour: 30, concurrent: 2 },
  model: { perHour: 6, concurrent: 2 },
};

// A background image job that has not finished in this window is treated as
// lost (e.g. the serverless function was recycled).
const IMAGE_JOB_STALE_MS = 8 * 60 * 1000;
const FINALIZING_STALE_MS = 5 * 60 * 1000;

export async function assertAiRateLimit(studentId, jobType) {
  const group = MODEL_JOB_TYPES.includes(jobType) ? MODEL_JOB_TYPES : IMAGE_JOB_TYPES;
  const limit = MODEL_JOB_TYPES.includes(jobType) ? LIMITS.model : LIMITS.image;
  const since = new Date(Date.now() - 60 * 60 * 1000);
  const [recent, active] = await Promise.all([
    prisma.processingJob.count({
      where: {
        studentId,
        jobType: { in: group },
        status: { notIn: ['FAILED', 'CANCELED'] },
        createdAt: { gte: since },
      },
    }),
    prisma.processingJob.count({
      where: { studentId, jobType: { in: group }, status: { in: ACTIVE_JOB_STATUSES } },
    }),
  ]);
  if (active >= limit.concurrent) {
    throw new HttpError(429, 'You already have AI jobs running. Please wait for them to finish.');
  }
  if (recent >= limit.perHour) {
    throw new HttpError(429, 'You have reached the hourly AI generation limit. Please try again later.');
  }
}

async function assertNoActiveJobForDesign(designId) {
  const active = await prisma.processingJob.findFirst({
    where: { designId, status: { in: ACTIVE_JOB_STATUSES } },
    select: { id: true },
  });
  if (active) {
    throw new HttpError(409, 'This design already has an AI job in progress.');
  }
}

async function failJob(jobId, error) {
  const message = (error?.message || 'Processing failed.').slice(0, 1000);
  console.error('[RIXA] Processing job failed', { jobId, reason: message });
  const job = await prisma.processingJob.update({
    where: { id: jobId },
    data: { status: 'FAILED', errorMessage: message, completedAt: new Date() },
  });
  if (job.designId) await recomputeDesignStatus(job.designId);
  return job;
}

// ---------------------------------------------------------------------------
// 2D image jobs (OpenAI edits): run after the HTTP response via next/server
// `after`, and the browser polls GET /api/jobs/[jobId].
// ---------------------------------------------------------------------------

export async function startImageJob({ user, design, jobType, sourceVersion, input, fabricMaterial }) {
  const provider = getImageProvider();
  if (!provider || !provider.isConfigured()) {
    throw new HttpError(
      503,
      `AI image generation is not configured on this server${
        provider ? ` (missing ${provider.missingConfiguration().join(', ')})` : ''
      }.`
    );
  }
  await assertAiRateLimit(user.id, jobType);
  if (design) await assertNoActiveJobForDesign(design.id);

  const job = await prisma.processingJob.create({
    data: {
      designId: design?.id ?? null,
      fabricMaterialId: fabricMaterial?.id ?? null,
      studentId: user.id,
      jobType,
      provider: provider.id,
      status: 'QUEUED',
      sourceVersionId: sourceVersion?.id ?? null,
      inputMetadata: input,
    },
  });
  if (design) {
    await prisma.design.update({ where: { id: design.id }, data: { status: 'PROCESSING' } });
  }

  after(async () => {
    try {
      await runImageJob(job.id);
    } catch (error) {
      await failJob(job.id, error).catch(() => {});
    }
  });

  return job;
}

async function runImageJob(jobId) {
  const claimed = await prisma.processingJob.updateMany({
    where: { id: jobId, status: 'QUEUED' },
    data: { status: 'RUNNING', startedAt: new Date(), progress: 10 },
  });
  if (claimed.count !== 1) return;

  const job = await prisma.processingJob.findUnique({ where: { id: jobId } });
  const provider = getImageProvider();
  const input = job.inputMetadata || {};

  // Resolve the source image (never modified; output is always a new asset).
  let sourceAsset;
  if (job.jobType === 'FABRIC_TEXTURE') {
    sourceAsset = await prisma.designAsset.findFirst({
      where: { id: input.referenceAssetId, ownerId: job.studentId },
    });
  } else {
    const version = await prisma.designVersion.findFirst({
      where: { id: job.sourceVersionId, designId: job.designId },
      include: { asset: true },
    });
    sourceAsset = version?.asset;
  }
  if (!sourceAsset || !sourceAsset.mimeType.startsWith('image/')) {
    throw new Error('The source image for this job could not be found.');
  }
  const sourceBuffer = await readAssetBuffer(sourceAsset);

  const prompt =
    job.jobType === 'SKETCH_TO_2D'
      ? buildSketchTo2dPrompt(input)
      : job.jobType === 'EDIT_2D'
        ? buildImageEditPrompt({ instruction: input.instruction })
        : buildFabricTexturePrompt(input);

  const result = await provider.editImage({
    images: [{ buffer: sourceBuffer, mimeType: sourceAsset.mimeType }],
    prompt,
    size: job.jobType === 'FABRIC_TEXTURE' ? '1024x1024' : '1024x1536',
    // OpenAI recommends a hashed, non-identifying end-user ID.
    safetyIdentifier: createHash('sha256').update(`rixa:${job.studentId}`).digest('hex'),
  });

  // Verify the output is a real, decodable image before saving it.
  const details = inspectImage(result.buffer, { minSide: 64 });

  await prisma.processingJob.update({ where: { id: jobId }, data: { progress: 85 } });

  const generationMetadata = {
    jobId,
    provider: provider.id,
    model: result.model,
    prompt,
    instruction: input.instruction || null,
    view: input.view || null,
    // A back view (or anything not visible in the source) is an AI inference.
    inferred: input.view === 'back',
    inferenceNote:
      input.view === 'back'
        ? 'AI-generated assumption: the back view was not in the original sketch and must be confirmed by the student.'
        : null,
    usage: result.usage,
  };

  if (job.jobType === 'FABRIC_TEXTURE') {
    const asset = await storeGeneratedAsset({
      ownerId: job.studentId,
      designId: null,
      assetType: 'TEXTURE_MAP',
      buffer: result.buffer,
      mimeType: details.mimeType,
      fileName: 'ai-fabric-texture.png',
      width: details.width,
      height: details.height,
      metadata: generationMetadata,
    });
    await prisma.fabricTexture.create({
      data: {
        fabricMaterialId: job.fabricMaterialId,
        assetId: asset.id,
        mapType: 'ALBEDO',
        metadata: { aiGenerated: true, jobId, sourceAssetId: sourceAsset.id },
      },
    });
    await prisma.processingJob.update({
      where: { id: jobId },
      data: {
        status: 'SUCCEEDED',
        progress: 100,
        completedAt: new Date(),
        outputMetadata: { assetId: asset.id, width: details.width, height: details.height },
      },
    });
    return;
  }

  const asset = await storeGeneratedAsset({
    ownerId: job.studentId,
    designId: job.designId,
    assetType: 'TWO_D_DESIGN',
    buffer: result.buffer,
    mimeType: details.mimeType,
    fileName: `2d-${input.view || 'edit'}.png`,
    width: details.width,
    height: details.height,
    metadata: { jobId, inferred: generationMetadata.inferred },
  });
  const label = await nextStageLabel(job.designId, 'TWO_D');
  const version = await createDesignVersion({
    designId: job.designId,
    stage: 'TWO_D',
    versionLabel:
      input.view === 'back' ? `${label} - Back view (AI inferred)` : label,
    sourceVersionId: job.sourceVersionId,
    assetId: asset.id,
    isAiGenerated: true,
    editDescription:
      job.jobType === 'EDIT_2D'
        ? `AI edit: ${String(input.instruction).slice(0, 500)}`
        : `AI 2D conversion (${input.view === 'back' ? 'back view, inferred' : 'front view'}).`,
    generationMetadata,
  });
  await prisma.processingJob.update({
    where: { id: jobId },
    data: {
      status: 'SUCCEEDED',
      progress: 100,
      completedAt: new Date(),
      resultVersionId: version.id,
      outputMetadata: { assetId: asset.id, width: details.width, height: details.height },
    },
  });
  await prisma.design.update({
    where: { id: job.designId },
    data: { currentStage: job.jobType === 'EDIT_2D' ? 'TWO_D_EDITING' : 'TWO_D_GENERATED' },
  });
  await recomputeDesignStatus(job.designId);
}

// ---------------------------------------------------------------------------
// 3D model jobs (Meshy): the task is created synchronously, then advanced
// each time the browser polls the job.
// ---------------------------------------------------------------------------

export async function startModelJob({ user, design, jobType, sourceVersion, input }) {
  const provider = getModelProvider();
  if (!provider || !provider.isConfigured()) {
    throw new HttpError(
      503,
      `AI 3D generation is not configured on this server${
        provider ? ` (missing ${provider.missingConfiguration().join(', ')})` : ''
      }.`
    );
  }
  await assertAiRateLimit(user.id, jobType);
  await assertNoActiveJobForDesign(design.id);

  const sourceBuffer = await readAssetBuffer(sourceVersion.asset);
  const safetyIdentifier = createHash('sha256').update(`rixa:${user.id}`).digest('hex');

  let created;
  try {
    if (jobType === 'GENERATE_3D') {
      created = await provider.createImageTo3dTask({
        imageBuffer: sourceBuffer,
        imageMimeType: sourceVersion.asset.mimeType,
        texturePrompt: input.texturePrompt || null,
      });
    } else {
      created = await provider.createRetextureTask({
        modelBuffer: sourceBuffer,
        texturePrompt: input.instruction,
        safetyIdentifier,
      });
    }
  } catch (error) {
    if (error instanceof HttpError || error?.provider || error?.code === 'STORAGE_UNAVAILABLE') {
      throw error;
    }
    throw new HttpError(400, error?.message || 'Unable to process this 3D garment request.');
  }

  // Built-in / synchronous providers (e.g. RIXA 3D sculpt) return the GLB immediately.
  if (created.immediateBuffer) {
    const geometry = inspectGlb(created.immediateBuffer);
    const job = await prisma.processingJob.create({
      data: {
        designId: design.id,
        studentId: user.id,
        jobType,
        provider: provider.id,
        status: 'FINALIZING',
        startedAt: new Date(),
        progress: 90,
        sourceVersionId: sourceVersion.id,
        inputMetadata: { ...input, providerRequest: created.request },
      },
    });

    try {
      const asset = await storeGeneratedAsset({
        ownerId: user.id,
        designId: design.id,
        assetType: 'THREE_D_MODEL',
        buffer: created.immediateBuffer,
        mimeType: 'model/gltf-binary',
        fileName: jobType === 'RETEXTURE_3D' ? 'garment-retextured.glb' : 'garment.glb',
        metadata: { jobId: job.id, geometry },
      });
      const label = await nextStageLabel(design.id, 'THREE_D');
      const version = await createDesignVersion({
        designId: design.id,
        stage: 'THREE_D',
        versionLabel: jobType === 'RETEXTURE_3D' ? `${label} - AI retexture` : label,
        sourceVersionId: sourceVersion.id,
        assetId: asset.id,
        isAiGenerated: true,
        editDescription:
          jobType === 'RETEXTURE_3D'
            ? `AI retexture (surface appearance only, geometry unchanged): ${String(input.instruction).slice(0, 500)}`
            : '3D garment generated from the approved 2D design.',
        generationMetadata: {
          jobId: job.id,
          provider: provider.id,
          providerRequest: created.request || null,
          texturePrompt: input.texturePrompt || input.instruction || null,
          geometry,
          geometryChanged: jobType !== 'RETEXTURE_3D',
        },
      });
      const completed = await prisma.processingJob.update({
        where: { id: job.id },
        data: {
          status: 'SUCCEEDED',
          progress: 100,
          completedAt: new Date(),
          resultVersionId: version.id,
          outputMetadata: { assetId: asset.id, geometry },
        },
      });
      await prisma.design.update({
        where: { id: design.id },
        data: {
          currentStage: jobType === 'RETEXTURE_3D' ? 'THREE_D_EDITING' : 'THREE_D_GENERATED',
        },
      });
      await recomputeDesignStatus(design.id);
      return completed;
    } catch (error) {
      await failJob(job.id, error);
      if (error instanceof HttpError || error?.provider || error?.code === 'STORAGE_UNAVAILABLE') {
        throw error;
      }
      throw new HttpError(400, error?.message || 'Could not save the generated 3D model.');
    }
  }

  const job = await prisma.processingJob.create({
    data: {
      designId: design.id,
      studentId: user.id,
      jobType,
      provider: provider.id,
      providerTaskId: created.taskId,
      status: 'RUNNING',
      startedAt: new Date(),
      progress: 1,
      sourceVersionId: sourceVersion.id,
      inputMetadata: { ...input, providerRequest: created.request },
    },
  });
  await prisma.design.update({ where: { id: design.id }, data: { status: 'PROCESSING' } });
  return job;
}

async function finalizeModelJob(job, task) {
  const claimed = await prisma.processingJob.updateMany({
    where: { id: job.id, status: 'RUNNING' },
    data: { status: 'FINALIZING', progress: 95 },
  });
  if (claimed.count !== 1) return; // another poll is finalizing it

  try {
    if (!task.glbUrl) throw new Error('The 3D provider finished but returned no GLB model.');
    const provider = getModelProvider();
    const buffer = await provider.downloadModel(task.glbUrl);
    const geometry = inspectGlb(buffer); // proves the file holds real mesh geometry

    const asset = await storeGeneratedAsset({
      ownerId: job.studentId,
      designId: job.designId,
      assetType: 'THREE_D_MODEL',
      buffer,
      mimeType: 'model/gltf-binary',
      fileName: job.jobType === 'RETEXTURE_3D' ? 'garment-retextured.glb' : 'garment.glb',
      metadata: { jobId: job.id, geometry },
    });
    const label = await nextStageLabel(job.designId, 'THREE_D');
    const input = job.inputMetadata || {};
    const version = await createDesignVersion({
      designId: job.designId,
      stage: 'THREE_D',
      versionLabel:
        job.jobType === 'RETEXTURE_3D' ? `${label} - AI retexture` : label,
      sourceVersionId: job.sourceVersionId,
      assetId: asset.id,
      isAiGenerated: true,
      editDescription:
        job.jobType === 'RETEXTURE_3D'
          ? `AI retexture (surface appearance only, geometry unchanged): ${String(input.instruction).slice(0, 500)}`
          : 'AI 3D garment generated from the approved 2D design.',
      generationMetadata: {
        jobId: job.id,
        provider: job.provider,
        providerTaskId: job.providerTaskId,
        providerRequest: input.providerRequest || null,
        texturePrompt: input.texturePrompt || input.instruction || null,
        geometry,
        geometryChanged: job.jobType !== 'RETEXTURE_3D',
        consumedCredits: task.consumedCredits,
      },
    });
    await prisma.processingJob.update({
      where: { id: job.id },
      data: {
        status: 'SUCCEEDED',
        progress: 100,
        completedAt: new Date(),
        resultVersionId: version.id,
        outputMetadata: { assetId: asset.id, geometry },
      },
    });
    await prisma.design.update({
      where: { id: job.designId },
      data: {
        currentStage: job.jobType === 'RETEXTURE_3D' ? 'THREE_D_EDITING' : 'THREE_D_GENERATED',
      },
    });
    await recomputeDesignStatus(job.designId);
  } catch (error) {
    await failJob(job.id, error);
  }
}

/**
 * Returns the current job, advancing provider-side state when needed.
 * Ownership must be checked by the caller.
 */
export async function refreshJob(job) {
  const now = Date.now();

  if (MODEL_JOB_TYPES.includes(job.jobType)) {
    if (job.status === 'FINALIZING' && now - job.updatedAt.getTime() > FINALIZING_STALE_MS) {
      await prisma.processingJob.updateMany({
        where: { id: job.id, status: 'FINALIZING' },
        data: { status: 'RUNNING' },
      });
      job = await prisma.processingJob.findUnique({ where: { id: job.id } });
    }
    if (job.status === 'RUNNING' && job.providerTaskId) {
      try {
        const task = await getModelProvider().getTask(job.providerTaskId);
        if (task.succeeded) {
          await finalizeModelJob(job, task);
        } else if (task.failed) {
          await failJob(job.id, new Error(task.errorMessage || `The 3D provider reported ${task.status}.`));
        } else {
          await prisma.processingJob.update({
            where: { id: job.id },
            data: { progress: Math.max(1, Math.min(94, task.progress)) },
          });
        }
      } catch (error) {
        // Transient provider errors keep the job running; the next poll retries.
        console.error('[RIXA] 3D job status check failed', { jobId: job.id, reason: error.message });
      }
      return prisma.processingJob.findUnique({ where: { id: job.id } });
    }
    return job;
  }

  if (
    ACTIVE_JOB_STATUSES.includes(job.status) &&
    now - (job.startedAt || job.createdAt).getTime() > IMAGE_JOB_STALE_MS
  ) {
    return failJob(job.id, new Error('The AI job did not finish in time. Please try again.'));
  }
  return job;
}
