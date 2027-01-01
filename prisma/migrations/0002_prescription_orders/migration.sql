-- Adds new tables only. No existing table or row is changed.

-- CreateTable
CREATE TABLE "PharmacistProfile" (
    "userId" INTEGER NOT NULL,
    "regNo" TEXT NOT NULL,
    "council" TEXT NOT NULL,
    "verifiedById" INTEGER NOT NULL,
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PharmacistProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "RxRequest" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "patientName" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "address" JSONB NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "quote" JSONB,
    "reason" TEXT NOT NULL DEFAULT '',
    "orderId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RxRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RxRequestFile" (
    "id" SERIAL NOT NULL,
    "requestId" INTEGER NOT NULL,
    "fileId" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,

    CONSTRAINT "RxRequestFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RxMessage" (
    "id" SERIAL NOT NULL,
    "requestId" INTEGER NOT NULL,
    "fromPharmacy" BOOLEAN NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RxMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PharmacistProfile_regNo_key" ON "PharmacistProfile"("regNo");

-- CreateIndex
CREATE UNIQUE INDEX "RxRequest_orderId_key" ON "RxRequest"("orderId");

-- CreateIndex
CREATE INDEX "RxRequest_userId_idx" ON "RxRequest"("userId");

-- CreateIndex
CREATE INDEX "RxRequest_status_idx" ON "RxRequest"("status");

-- CreateIndex
CREATE INDEX "RxRequestFile_requestId_idx" ON "RxRequestFile"("requestId");

-- CreateIndex
CREATE INDEX "RxRequestFile_sha256_idx" ON "RxRequestFile"("sha256");

-- CreateIndex
CREATE INDEX "RxMessage_requestId_idx" ON "RxMessage"("requestId");

-- AddForeignKey
ALTER TABLE "RxRequestFile" ADD CONSTRAINT "RxRequestFile_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "RxRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RxMessage" ADD CONSTRAINT "RxMessage_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "RxRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
