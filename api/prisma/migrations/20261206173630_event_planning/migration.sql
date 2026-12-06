-- AlterTable
ALTER TABLE "Warehouse" ADD COLUMN     "visitOrder" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "AssetCategory" ADD COLUMN     "parentId" TEXT;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "gearBackAt" TIMESTAMP(3),
ADD COLUMN     "gearOutAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "EventRequirement" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "categoryId" TEXT,
    "assetId" TEXT,
    "quantity" INTEGER NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventRequirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reservation" (
    "id" TEXT NOT NULL,
    "requirementId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Reservation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EventRequirement_eventId_idx" ON "EventRequirement"("eventId");

-- CreateIndex
CREATE INDEX "Reservation_assetId_idx" ON "Reservation"("assetId");

-- CreateIndex
CREATE UNIQUE INDEX "Reservation_requirementId_assetId_key" ON "Reservation"("requirementId", "assetId");

-- AddForeignKey
ALTER TABLE "AssetCategory" ADD CONSTRAINT "AssetCategory_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "AssetCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRequirement" ADD CONSTRAINT "EventRequirement_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRequirement" ADD CONSTRAINT "EventRequirement_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "AssetCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRequirement" ADD CONSTRAINT "EventRequirement_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "EventRequirement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Prisma does not model CHECK constraints; they are hand-written and must be kept when regenerating this file.
-- AddCheck
ALTER TABLE "EventRequirement" ADD CONSTRAINT "EventRequirement_one_target_check" CHECK (num_nonnulls("categoryId", "assetId") = 1);

-- AddCheck
ALTER TABLE "EventRequirement" ADD CONSTRAINT "EventRequirement_quantity_check" CHECK ("quantity" > 0);

-- AddCheck
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_quantity_check" CHECK ("quantity" > 0);
