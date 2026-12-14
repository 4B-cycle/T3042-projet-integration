export function lireTokenUrl() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get("token");
  return token ? token.trim() : "";
}

async function lireJsonSecurise(reponse) {
  try {
    return await reponse.json();
  } catch {
    return null;
  }
}

export async function chargerCircuit(token) {
  const reponse = await fetch(`/atelier/circuit?token=${encodeURIComponent(token)}`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  const data = await lireJsonSecurise(reponse);
  if (!reponse.ok) {
    const msg = data?.error ?? `Erreur HTTP ${reponse.status}`;
    const err = new Error(msg);
    err.status = reponse.status;
    throw err;
  }
  return data;
}

export async function verifierCircuit(token, schema) {
  const reponse = await fetch("/atelier/circuit/verifier", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-atelier-token": token,
    },
    body: JSON.stringify({ schema }),
  });
  const data = await lireJsonSecurise(reponse);
  if (!reponse.ok) {
    const msg = data?.error ?? `Erreur HTTP ${reponse.status}`;
    const err = new Error(msg);
    err.status = reponse.status;
    throw err;
  }
  return data;
}

export async function enregistrerSolution(token, payload) {
  const reponse = await fetch("/atelier/circuit/solution", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "x-atelier-token": token,
    },
    body: JSON.stringify(payload),
  });
  const data = await lireJsonSecurise(reponse);
  if (!reponse.ok) {
    const msg = data?.error ?? `Erreur HTTP ${reponse.status}`;
    const err = new Error(msg);
    err.status = reponse.status;
    throw err;
  }
  return data;
}
