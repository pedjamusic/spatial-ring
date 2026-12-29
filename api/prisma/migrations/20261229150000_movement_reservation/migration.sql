-- AlterTable
ALTER TABLE "Movement" ADD COLUMN     "reservationId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Movement_reservationId_type_key" ON "Movement"("reservationId", "type");

-- AddForeignKey
ALTER TABLE "Movement" ADD CONSTRAINT "Movement_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
