-- CreateTable
CREATE TABLE "reviews" (
    "review_id" SERIAL NOT NULL,
    "patient_id" INTEGER NOT NULL,
    "doctor_id" INTEGER NOT NULL,
    "review_rating" INTEGER NOT NULL,
    "review_comment" VARCHAR(1000),
    "review_hidden" BOOLEAN NOT NULL DEFAULT false,
    "review_hidden_reason" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("review_id")
);

-- CreateIndex
CREATE INDEX "reviews_doctor_id_review_hidden_created_at_idx" ON "reviews"("doctor_id", "review_hidden", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_patient_id_doctor_id_key" ON "reviews"("patient_id", "doctor_id");

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("patient_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("doctor_id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Business rules Prisma cannot express
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_rating_check" CHECK ("review_rating" BETWEEN 1 AND 5);
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_comment_check" CHECK ("review_comment" IS NULL OR length(btrim("review_comment")) > 0);
