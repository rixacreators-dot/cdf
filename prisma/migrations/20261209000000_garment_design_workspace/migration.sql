-- CreateEnum
CREATE TYPE "DesignStatus" AS ENUM ('DRAFT', 'PROCESSING', 'COMPLETED');

-- CreateEnum
CREATE TYPE "DesignStage" AS ENUM ('UPLOADED', 'TWO_D_GENERATED', 'TWO_D_EDITING', 'TWO_D_APPROVED', 'THREE_D_GENERATED', 'THREE_D_EDITING');

-- CreateEnum
CREATE TYPE "DesignAssetType" AS ENUM ('ORIGINAL_SKETCH', 'REFERENCE_IMAGE', 'TWO_D_DESIGN', 'TECHNICAL_FLAT', 'THREE_D_MODEL', 'FABRIC_SWATCH', 'TEXTURE_MAP', 'EDITOR_DOCUMENT');

-- CreateEnum
CREATE TYPE "DesignVersionStage" AS ENUM ('ORIGINAL', 'TWO_D', 'THREE_D');

-- CreateEnum
CREATE TYPE "ProcessingJobType" AS ENUM ('SKETCH_TO_2D', 'EDIT_2D', 'GENERATE_3D', 'RETEXTURE_3D', 'FABRIC_TEXTURE');

-- CreateEnum
CREATE TYPE "ProcessingJobStatus" AS ENUM ('QUEUED', 'RUNNING', 'FINALIZING', 'SUCCEEDED', 'FAILED', 'CANCELED');

-- CreateEnum
CREATE TYPE "FabricVerificationStatus" AS ENUM ('NOT_MEASURED', 'SUPPLIER_STATED', 'STAFF_VERIFIED', 'LAB_MEASURED');

-- CreateEnum
CREATE TYPE "TextureMapType" AS ENUM ('SWATCH', 'ALBEDO', 'NORMAL', 'ROUGHNESS', 'METALLIC', 'AMBIENT_OCCLUSION');

-- CreateTable
CREATE TABLE "Design" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "DesignStatus" NOT NULL DEFAULT 'DRAFT',
    "currentStage" "DesignStage" NOT NULL DEFAULT 'UPLOADED',
    "originalAssetId" TEXT,
    "approvedVersionId" TEXT,
    "trainingConsent" BOOLEAN NOT NULL DEFAULT false,
    "trainingConsentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Design_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DesignAsset" (
    "id" TEXT NOT NULL,
    "designId" TEXT,
    "ownerId" TEXT NOT NULL,
    "assetType" "DesignAssetType" NOT NULL,
    "storageProvider" TEXT NOT NULL,
    "objectKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "checksum" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DesignAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DesignVersion" (
    "id" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "stage" "DesignVersionStage" NOT NULL,
    "versionLabel" TEXT NOT NULL,
    "sourceVersionId" TEXT,
    "assetId" TEXT,
    "editorAssetId" TEXT,
    "editDescription" TEXT,
    "isAiGenerated" BOOLEAN NOT NULL DEFAULT false,
    "generationMetadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DesignVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProcessingJob" (
    "id" TEXT NOT NULL,
    "designId" TEXT,
    "fabricMaterialId" TEXT,
    "studentId" TEXT NOT NULL,
    "jobType" "ProcessingJobType" NOT NULL,
    "provider" TEXT NOT NULL,
    "providerTaskId" TEXT,
    "status" "ProcessingJobStatus" NOT NULL DEFAULT 'QUEUED',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "sourceVersionId" TEXT,
    "resultVersionId" TEXT,
    "inputMetadata" JSONB,
    "outputMetadata" JSONB,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProcessingJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FabricMaterial" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "composition" TEXT,
    "weaveType" TEXT,
    "knitType" TEXT,
    "gsm" DOUBLE PRECISION,
    "thicknessMm" DOUBLE PRECISION,
    "stretch" TEXT,
    "elasticity" TEXT,
    "flexibility" TEXT,
    "stiffness" TEXT,
    "roughness" TEXT,
    "surfaceTexture" TEXT,
    "transparency" TEXT,
    "drapeProperties" TEXT,
    "shrinkage" TEXT,
    "sourceInfo" TEXT,
    "verificationStatus" "FabricVerificationStatus" NOT NULL DEFAULT 'NOT_MEASURED',
    "renderPreset" JSONB,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FabricMaterial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FabricTexture" (
    "id" TEXT NOT NULL,
    "fabricMaterialId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "mapType" "TextureMapType" NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FabricTexture_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DesignMaterialAssignment" (
    "id" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "fabricMaterialId" TEXT,
    "assetId" TEXT,
    "materialProperties" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DesignMaterialAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Design_originalAssetId_key" ON "Design"("originalAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "Design_approvedVersionId_key" ON "Design"("approvedVersionId");

-- CreateIndex
CREATE INDEX "Design_studentId_updatedAt_idx" ON "Design"("studentId", "updatedAt");

-- CreateIndex
CREATE INDEX "Design_studentId_status_idx" ON "Design"("studentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DesignAsset_objectKey_key" ON "DesignAsset"("objectKey");

-- CreateIndex
CREATE INDEX "DesignAsset_designId_assetType_idx" ON "DesignAsset"("designId", "assetType");

-- CreateIndex
CREATE INDEX "DesignAsset_ownerId_idx" ON "DesignAsset"("ownerId");

-- CreateIndex
CREATE INDEX "DesignVersion_designId_stage_idx" ON "DesignVersion"("designId", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "DesignVersion_designId_versionNumber_key" ON "DesignVersion"("designId", "versionNumber");

-- CreateIndex
CREATE INDEX "ProcessingJob_studentId_createdAt_idx" ON "ProcessingJob"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "ProcessingJob_designId_status_idx" ON "ProcessingJob"("designId", "status");

-- CreateIndex
CREATE INDEX "FabricMaterial_category_idx" ON "FabricMaterial"("category");

-- CreateIndex
CREATE INDEX "FabricMaterial_createdById_idx" ON "FabricMaterial"("createdById");

-- CreateIndex
CREATE INDEX "FabricTexture_fabricMaterialId_mapType_idx" ON "FabricTexture"("fabricMaterialId", "mapType");

-- CreateIndex
CREATE INDEX "DesignMaterialAssignment_designId_idx" ON "DesignMaterialAssignment"("designId");

-- CreateIndex
CREATE INDEX "DesignMaterialAssignment_versionId_idx" ON "DesignMaterialAssignment"("versionId");

-- AddForeignKey
ALTER TABLE "Design" ADD CONSTRAINT "Design_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Design" ADD CONSTRAINT "Design_originalAssetId_fkey" FOREIGN KEY ("originalAssetId") REFERENCES "DesignAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Design" ADD CONSTRAINT "Design_approvedVersionId_fkey" FOREIGN KEY ("approvedVersionId") REFERENCES "DesignVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignAsset" ADD CONSTRAINT "DesignAsset_designId_fkey" FOREIGN KEY ("designId") REFERENCES "Design"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignAsset" ADD CONSTRAINT "DesignAsset_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignVersion" ADD CONSTRAINT "DesignVersion_designId_fkey" FOREIGN KEY ("designId") REFERENCES "Design"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignVersion" ADD CONSTRAINT "DesignVersion_sourceVersionId_fkey" FOREIGN KEY ("sourceVersionId") REFERENCES "DesignVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignVersion" ADD CONSTRAINT "DesignVersion_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "DesignAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignVersion" ADD CONSTRAINT "DesignVersion_editorAssetId_fkey" FOREIGN KEY ("editorAssetId") REFERENCES "DesignAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcessingJob" ADD CONSTRAINT "ProcessingJob_designId_fkey" FOREIGN KEY ("designId") REFERENCES "Design"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcessingJob" ADD CONSTRAINT "ProcessingJob_fabricMaterialId_fkey" FOREIGN KEY ("fabricMaterialId") REFERENCES "FabricMaterial"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcessingJob" ADD CONSTRAINT "ProcessingJob_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FabricMaterial" ADD CONSTRAINT "FabricMaterial_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FabricTexture" ADD CONSTRAINT "FabricTexture_fabricMaterialId_fkey" FOREIGN KEY ("fabricMaterialId") REFERENCES "FabricMaterial"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FabricTexture" ADD CONSTRAINT "FabricTexture_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "DesignAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignMaterialAssignment" ADD CONSTRAINT "DesignMaterialAssignment_designId_fkey" FOREIGN KEY ("designId") REFERENCES "Design"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignMaterialAssignment" ADD CONSTRAINT "DesignMaterialAssignment_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "DesignVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignMaterialAssignment" ADD CONSTRAINT "DesignMaterialAssignment_fabricMaterialId_fkey" FOREIGN KEY ("fabricMaterialId") REFERENCES "FabricMaterial"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignMaterialAssignment" ADD CONSTRAINT "DesignMaterialAssignment_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "DesignAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Seed: system fabric categories (idempotent). Physical properties are NULL = Not measured.
INSERT INTO "FabricMaterial" ("id","name","category","weaveType","knitType","sourceInfo","verificationStatus","renderPreset","isSystem","createdAt","updatedAt") VALUES
('fabric_sys_cotton','Cotton','Cotton',NULL,NULL,'RIXA generic fabric category. Physical properties have not been measured; add supplier or lab data before relying on them.','NOT_MEASURED','{"color": "#efe9df", "roughness": 0.9, "sheen": 0.25, "sheenRoughness": 0.8, "weave": "plain", "opacity": 1.0, "presetNote": "Visual rendering preset only - not a physical measurement."}'::jsonb,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('fabric_sys_silk','Silk','Silk',NULL,NULL,'RIXA generic fabric category. Physical properties have not been measured; add supplier or lab data before relying on them.','NOT_MEASURED','{"color": "#e9dcc7", "roughness": 0.35, "sheen": 0.9, "sheenRoughness": 0.3, "weave": "plain", "opacity": 1.0, "presetNote": "Visual rendering preset only - not a physical measurement."}'::jsonb,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('fabric_sys_linen','Linen','Linen',NULL,NULL,'RIXA generic fabric category. Physical properties have not been measured; add supplier or lab data before relying on them.','NOT_MEASURED','{"color": "#d9cdb8", "roughness": 0.95, "sheen": 0.15, "sheenRoughness": 0.9, "weave": "plain", "opacity": 1.0, "presetNote": "Visual rendering preset only - not a physical measurement."}'::jsonb,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('fabric_sys_polyester','Polyester','Polyester',NULL,NULL,'RIXA generic fabric category. Physical properties have not been measured; add supplier or lab data before relying on them.','NOT_MEASURED','{"color": "#e4e4e8", "roughness": 0.55, "sheen": 0.4, "sheenRoughness": 0.5, "weave": "plain", "opacity": 1.0, "presetNote": "Visual rendering preset only - not a physical measurement."}'::jsonb,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('fabric_sys_rayon','Rayon','Rayon',NULL,NULL,'RIXA generic fabric category. Physical properties have not been measured; add supplier or lab data before relying on them.','NOT_MEASURED','{"color": "#e8e0d4", "roughness": 0.6, "sheen": 0.5, "sheenRoughness": 0.5, "weave": "plain", "opacity": 1.0, "presetNote": "Visual rendering preset only - not a physical measurement."}'::jsonb,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('fabric_sys_wool','Wool','Wool',NULL,NULL,'RIXA generic fabric category. Physical properties have not been measured; add supplier or lab data before relying on them.','NOT_MEASURED','{"color": "#b9a58c", "roughness": 1.0, "sheen": 0.6, "sheenRoughness": 1.0, "weave": "twill", "opacity": 1.0, "presetNote": "Visual rendering preset only - not a physical measurement."}'::jsonb,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('fabric_sys_denim','Denim','Denim','Twill',NULL,'RIXA generic fabric category. Physical properties have not been measured; add supplier or lab data before relying on them.','NOT_MEASURED','{"color": "#3b4f6e", "roughness": 0.92, "sheen": 0.1, "sheenRoughness": 0.9, "weave": "twill", "opacity": 1.0, "presetNote": "Visual rendering preset only - not a physical measurement."}'::jsonb,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('fabric_sys_satin','Satin','Satin','Satin weave',NULL,'RIXA generic fabric category. Physical properties have not been measured; add supplier or lab data before relying on them.','NOT_MEASURED','{"color": "#d8c3a5", "roughness": 0.22, "sheen": 1.0, "sheenRoughness": 0.2, "weave": "satin", "opacity": 1.0, "presetNote": "Visual rendering preset only - not a physical measurement."}'::jsonb,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('fabric_sys_chiffon','Chiffon','Chiffon',NULL,NULL,'RIXA generic fabric category. Physical properties have not been measured; add supplier or lab data before relying on them.','NOT_MEASURED','{"color": "#f2e8ea", "roughness": 0.6, "sheen": 0.4, "sheenRoughness": 0.5, "weave": "sheer", "opacity": 0.72, "presetNote": "Visual rendering preset only - not a physical measurement."}'::jsonb,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('fabric_sys_georgette','Georgette','Georgette',NULL,NULL,'RIXA generic fabric category. Physical properties have not been measured; add supplier or lab data before relying on them.','NOT_MEASURED','{"color": "#efe3dc", "roughness": 0.7, "sheen": 0.3, "sheenRoughness": 0.6, "weave": "sheer", "opacity": 0.8, "presetNote": "Visual rendering preset only - not a physical measurement."}'::jsonb,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('fabric_sys_velvet','Velvet','Velvet','Pile weave',NULL,'RIXA generic fabric category. Physical properties have not been measured; add supplier or lab data before relying on them.','NOT_MEASURED','{"color": "#5b1f2b", "roughness": 0.85, "sheen": 1.0, "sheenRoughness": 0.55, "weave": "pile", "opacity": 1.0, "presetNote": "Visual rendering preset only - not a physical measurement."}'::jsonb,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('fabric_sys_organza','Organza','Organza',NULL,NULL,'RIXA generic fabric category. Physical properties have not been measured; add supplier or lab data before relying on them.','NOT_MEASURED','{"color": "#f6f1ea", "roughness": 0.4, "sheen": 0.5, "sheenRoughness": 0.3, "weave": "sheer", "opacity": 0.55, "presetNote": "Visual rendering preset only - not a physical measurement."}'::jsonb,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('fabric_sys_knit','Knit Jersey','Knit fabrics',NULL,'Knit (type not specified)','RIXA generic fabric category. Physical properties have not been measured; add supplier or lab data before relying on them.','NOT_MEASURED','{"color": "#cfd6d2", "roughness": 0.88, "sheen": 0.35, "sheenRoughness": 0.8, "weave": "knit", "opacity": 1.0, "presetNote": "Visual rendering preset only - not a physical measurement."}'::jsonb,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('fabric_sys_blend','Blended Fabric','Blended fabrics',NULL,NULL,'RIXA generic fabric category. Physical properties have not been measured; add supplier or lab data before relying on them.','NOT_MEASURED','{"color": "#e2dbd0", "roughness": 0.75, "sheen": 0.3, "sheenRoughness": 0.7, "weave": "plain", "opacity": 1.0, "presetNote": "Visual rendering preset only - not a physical measurement."}'::jsonb,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
