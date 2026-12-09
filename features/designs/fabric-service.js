import { prisma } from '@/lib/prisma';
import { assetUrl, HttpError } from '@/features/designs/design-service';

export const FABRIC_PROPERTY_FIELDS = [
  'composition', 'weaveType', 'knitType', 'stretch', 'elasticity', 'flexibility',
  'stiffness', 'roughness', 'surfaceTexture', 'transparency', 'drapeProperties',
  'shrinkage', 'sourceInfo',
];

export function serializeFabric(fabric) {
  return {
    id: fabric.id,
    name: fabric.name,
    category: fabric.category,
    isSystem: fabric.isSystem,
    isOwn: !fabric.isSystem,
    gsm: fabric.gsm,
    thicknessMm: fabric.thicknessMm,
    verificationStatus: fabric.verificationStatus,
    renderPreset: fabric.renderPreset || {},
    ...Object.fromEntries(FABRIC_PROPERTY_FIELDS.map((field) => [field, fabric[field] ?? null])),
    textures: (fabric.textures || []).map((texture) => ({
      id: texture.id,
      mapType: texture.mapType,
      assetId: texture.assetId,
      url: assetUrl(texture.assetId),
      aiGenerated: Boolean(texture.metadata?.aiGenerated),
      createdAt: texture.createdAt.toISOString(),
    })),
  };
}

/**
 * System fabrics plus the student's own custom fabrics. Other students'
 * custom fabrics are never returned.
 */
export async function listFabricsForStudent(studentId) {
  const fabrics = await prisma.fabricMaterial.findMany({
    where: { OR: [{ isSystem: true }, { createdById: studentId }] },
    include: { textures: { orderBy: { createdAt: 'desc' } } },
    orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
  });
  return fabrics.map(serializeFabric);
}

export async function getVisibleFabric(studentId, fabricId) {
  if (!fabricId) return null;
  const fabric = await prisma.fabricMaterial.findFirst({
    where: { id: fabricId, OR: [{ isSystem: true }, { createdById: studentId }] },
  });
  if (!fabric) throw new HttpError(404, 'Fabric not found.');
  return fabric;
}

export async function requireOwnFabric(studentId, fabricId) {
  const fabric = await prisma.fabricMaterial.findFirst({
    where: { id: fabricId, createdById: studentId, isSystem: false },
  });
  if (!fabric) throw new HttpError(404, 'Custom fabric not found.');
  return fabric;
}
