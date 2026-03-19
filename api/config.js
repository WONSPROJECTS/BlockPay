export default function handler(req, res) {
  // Retorna apenas chaves publicas para o frontend (Supabase)
  // O token do PagBank NUNCA deve ser retornado aqui.
  res.status(200).json({
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || "",
    supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""
  });
}
