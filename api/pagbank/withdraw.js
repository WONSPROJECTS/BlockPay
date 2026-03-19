export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const pagbankToken = process.env.PAGBANK_TOKEN;
  const isProduction = process.env.PAGBANK_ENV === 'production';
  const baseUrl = isProduction ? "https://api.pagseguro.com" : "https://sandbox.api.pagseguro.com";

  if (!pagbankToken) {
    return res.status(500).json({ error: 'PAGBANK_TOKEN not configured in Vercel' });
  }

  try {
    const response = await fetch(`${baseUrl}/instant-payments`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${pagbankToken}`,
        "x-api-version": "4.0"
      },
      body: JSON.stringify(req.body)
    });

    const data = await response.json();
    return res.status(response.status).json(data);
  } catch (error) {
    console.error("Withdraw Proxy Error:", error);
    return res.status(500).json({ error: 'Internal Server Error forwarding request to PagBank' });
  }
}
