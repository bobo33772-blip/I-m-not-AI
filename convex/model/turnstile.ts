const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** 봇 확인을 켰는지. 비밀 키를 넣으면 켜진다. */
export const asksCloudflare = () => Boolean(process.env.TURNSTILE_SECRET_KEY);

/**
 * Cloudflare Turnstile로 사람인지 확인한다. 켜지 않았거나 Cloudflare가 답하지 않으면 unknown이다.
 * Cloudflare가 멈췄을 때 아무도 못 들어오면 안 되므로 unknown도 들여보낸다.
 * 대신 네트워크마다 들어오는 수를 더 빡빡하게 센다(limits.ts).
 */
export async function checkHuman(proof: string | undefined): Promise<"human" | "bot" | "unknown"> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return "unknown";
  if (!proof || proof.length > 2048) return "bot";
  try {
    const response = await fetch(VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, response: proof }),
      signal: AbortSignal.timeout(5000),
    });
    const result: { success?: boolean; "error-codes"?: string[] } = await response.json();
    if (result.success) return "human";
    // 비밀 키가 틀린 것은 사용자 잘못이 아니다. 기록에 남기고, 고칠 때까지는 막는다.
    console.warn("봇 확인 실패", result["error-codes"]);
    return result["error-codes"]?.includes("internal-error") ? "unknown" : "bot";
  } catch (error) {
    console.error("봇 확인 서버에 닿지 못함", error);
    return "unknown";
  }
}
