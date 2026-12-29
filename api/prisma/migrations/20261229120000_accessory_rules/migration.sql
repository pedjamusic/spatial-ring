-- CreateTable
CREATE TABLE "AccessoryRule" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "accessoryId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "oncePerEvent" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccessoryRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccessoryRule_accessoryId_idx" ON "AccessoryRule"("accessoryId");

-- CreateIndex
CREATE UNIQUE INDEX "AccessoryRule_assetId_accessoryId_key" ON "AccessoryRule"("assetId", "accessoryId");

-- AddForeignKey
ALTER TABLE "AccessoryRule" ADD CONSTRAINT "AccessoryRule_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessoryRule" ADD CONSTRAINT "AccessoryRule_accessoryId_fkey" FOREIGN KEY ("accessoryId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Prisma does not model CHECK constraints; they are hand-written and must be kept when regenerating this file.
-- AddCheck
ALTER TABLE "AccessoryRule" ADD CONSTRAINT "AccessoryRule_quantity_check" CHECK ("quantity" > 0);

-- AddCheck
ALTER TABLE "AccessoryRule" ADD CONSTRAINT "AccessoryRule_not_itself_check" CHECK ("assetId" <> "accessoryId");
