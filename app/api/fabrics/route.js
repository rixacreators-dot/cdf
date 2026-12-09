import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { readJson, studentRoute } from '@/features/designs/api';
import { listFabricsForStudent, serializeFabric } from '@/features/designs/fabric-service';

export const GET = studentRoute(async ({ user }) => {
  return NextResponse.json({ fabrics: await listFabricsForStudent(user.id) });
});

const optionalText = z.string().trim().max(200).nullable().optional().transform((v) => v || null);
const optionalNumber = z.number().positive().max(5000).nullable().optional();

export const fabricSchema = z.object({
  name: z.string().trim().min(2).max(80),
  category: z.string().trim().min(2).max(60),
  composition: optionalText,
  weaveType: optionalText,
  knitType: optionalText,
  gsm: optionalNumber,
  thicknessMm: optionalNumber,
  stretch: optionalText,
  elasticity: optionalText,
  flexibility: optionalText,
  stiffness: optionalText,
  roughness: optionalText,
  surfaceTexture: optionalText,
  transparency: optionalText,
  drapeProperties: optionalText,
  shrinkage: optionalText,
  sourceInfo: z.string().trim().max(1000).nullable().optional().transform((v) => v || null),
  verificationStatus: z.enum(['NOT_MEASURED', 'SUPPLIER_STATED']).default('NOT_MEASURED'),
  renderPreset: z
    .object({
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      roughness: z.number().min(0).max(1),
      sheen: z.number().min(0).max(1),
      opacity: z.number().min(0.2).max(1),
      weave: z.enum(['plain', 'twill', 'satin', 'knit', 'pile', 'sheer']),
    })
    .optional(),
});

/**
 * Students can add custom fabrics. Only measured/stated values they enter are
 * stored; blank fields stay null and display as "Not measured".
 * STAFF_VERIFIED / LAB_MEASURED can only be set by staff tooling.
 */
export const POST = studentRoute(async ({ request, user }) => {
  const body = fabricSchema.parse(await readJson(request));
  const fabric = await prisma.fabricMaterial.create({
    data: {
      ...body,
      renderPreset: {
        ...(body.renderPreset || { color: '#e8e0d4', roughness: 0.8, sheen: 0.3, opacity: 1, weave: 'plain' }),
        sheenRoughness: 0.6,
        presetNote: 'Visual rendering preset only - not a physical measurement.',
      },
      isSystem: false,
      createdById: user.id,
    },
    include: { textures: true },
  });
  return NextResponse.json({ fabric: serializeFabric(fabric) }, { status: 201 });
});
