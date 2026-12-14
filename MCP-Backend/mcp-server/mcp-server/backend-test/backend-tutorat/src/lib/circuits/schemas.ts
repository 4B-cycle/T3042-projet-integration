import { z } from "zod";
import { schemaCircuitDataSchema, typeComposantSchema } from "./types.js";

export { schemaCircuitDataSchema };

export const idExerciceParams = z.object({
  idExercice: z.coerce.number().int().positive(),
});

export const etudiantCircuitParams = z.object({
  id: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[A-Za-z0-9_-]+$/),
  idExercice: z.coerce.number().int().positive(),
});

export const upsertSchemaCircuitBody = z.object({
  type_circuit: z.string().trim().min(1).max(100),
  schema_initial: schemaCircuitDataSchema,
  schema_solution: schemaCircuitDataSchema,
  composants_autorises: z.array(typeComposantSchema).min(1),
});

export const verifierCircuitBody = z.object({
  schema: schemaCircuitDataSchema,
});

export const modifierSolutionBody = z.object({
  type_circuit: z.string().trim().min(1).max(100).optional(),
  enonce: z.string().trim().min(1).max(2000).optional(),
  schema_initial: schemaCircuitDataSchema,
  schema_solution: schemaCircuitDataSchema,
  composants_autorises: z.array(typeComposantSchema).min(1),
});

export const atelierTokenQuery = z.object({
  token: z.string().min(1).max(2000).optional(),
});

export const claimsAtelierSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("etudiant"),
    etudiantId: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
    exerciceId: z.number().int().positive(),
    iat: z.number().int(),
    exp: z.number().int(),
  }),
  z.object({
    mode: z.literal("prof"),
    exerciceId: z.number().int().positive(),
    iat: z.number().int(),
    exp: z.number().int(),
  }),
]);

export type ClaimsAtelier = z.infer<typeof claimsAtelierSchema>;
