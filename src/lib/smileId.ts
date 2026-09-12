import { IDApi, JOB_TYPE } from "smile-identity-core";
import { env, requireConfigured } from "../config/env";

export type IdVerificationInput = {
  jobId: string;
  userId: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string; // "YYYY-MM-DD"
  idType: string; // e.g. "NATIONAL_ID", "PASSPORT", "DRIVERS_LICENSE" — see Smile ID's supported ID types per country
  idNumber: string;
};

export type IdVerificationResult = {
  resultCode: string;
  resultText: string;
  actions: Record<string, string>;
  raw: unknown;
};

// Smile ID's Enhanced KYC response shape isn't published as a formal type
// by their SDK (submit_job is generic), so this is defined here based on
// their documented response fields — worth double-checking against a real
// sandbox response the first time this actually runs.
type SmileEnhancedKycResponse = {
  ResultCode?: string;
  ResultText?: string;
  Actions?: Record<string, string>;
  [key: string]: unknown;
};

function getClient() {
  const partnerId = requireConfigured(env.SMILE_ID_PARTNER_ID, "SMILE_ID_PARTNER_ID");
  const apiKey = requireConfigured(env.SMILE_ID_API_KEY, "SMILE_ID_API_KEY");
  const server = env.SMILE_ID_ENV === "production" ? "1" : "0";

  return new IDApi(partnerId, apiKey, server);
}

/**
 * Enhanced KYC: checks the submitted name + DOB against the ID number on
 * file with the relevant government registry (NIN, passport, etc.) and
 * tells us whether they match — this is exactly the "name doesn't
 * correlate with the document" check the ID verification screen needs.
 *
 * This does NOT do a selfie/face match — that's a separate product
 * (Biometric KYC / SmartSelfie) and isn't needed here since the frontend
 * flow collects the ID *before* the profile photo exists.
 */
export async function verifyIdEnhancedKyc(input: IdVerificationInput): Promise<IdVerificationResult> {
  const connection = getClient();

  const response = await connection.submit_job<SmileEnhancedKycResponse>(
    {
      job_id: input.jobId,
      user_id: input.userId,
      job_type: JOB_TYPE.ENHANCED_KYC,
    },
    {
      first_name: input.firstName,
      last_name: input.lastName,
      country: "NG",
      id_type: input.idType,
      id_number: input.idNumber,
      dob: input.dateOfBirth,
    }
  );

  return {
    resultCode: response.ResultCode ?? "unknown",
    resultText: response.ResultText ?? "",
    actions: response.Actions ?? {},
    raw: response,
  };
}
