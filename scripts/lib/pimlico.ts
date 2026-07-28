import { requireEnv } from "./env.js";

export function getPimlicoUrl(): string {
    const apiKey = requireEnv("PIMLICO_API_KEY");
    return `https://api.pimlico.io/v2/sepolia/rpc?apikey=${apiKey}`;
}

export async function pimlicoRpc<T>(method: string, params: unknown[] = []): Promise<T> {
    const res = await fetch(getPimlicoUrl(), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });

    const json = (await res.json()) as { result?: T; error?: { message: string; data?: unknown } };

    if (json.error) {
        throw new Error(`${method}: ${json.error.message}${json.error.data ? ` ${JSON.stringify(json.error.data)}` : ""}`);
    }

    return json.result as T;
}