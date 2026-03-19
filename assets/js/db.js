// =====================================================
// DATABASE MANAGER - Supabase integration
// =====================================================

const DB = {
  supabase: null,
  isReady: false,

  async init() {
    try {
      const res = await fetch('/api/config');
      const config = await res.json();
      if (!config.supabaseUrl || !config.supabaseAnonKey) {
        console.warn("Supabase não configurado. Adicione NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY no Vercel.");
        return;
      }
      this.supabase = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);
      this.isReady = true;
    } catch (e) {
      console.error("Falha ao inicializar Supabase", e);
    }
  },

  // USERS
  async findUser(email) {
    if (!this.isReady) return null;
    const { data } = await this.supabase.from('users').select('*').ilike('email', email).single();
    return data || null;
  },

  async findUserById(id) {
    if (!this.isReady) return null;
    const { data } = await this.supabase.from('users').select('*').eq('id', id).single();
    return data || null;
  },

  async createUser(data) {
    if (!this.isReady) return { error: "Banco de dados indisponível." };
    const existing = await this.findUser(data.email);
    if (existing) return { error: "Email já cadastrado" };

    const newUser = {
      id: "user_" + Date.now(),
      name: data.name,
      email: data.email.toLowerCase(),
      password: data.password, // Em produção, NUNCA salvar senha em texto puro!
      role: "user",
      balance: 0.00,
      avatar: data.name.charAt(0).toUpperCase(),
    };

    const { error } = await this.supabase.from('users').insert([newUser]);
    if (error) return { error: error.message };
    
    return { user: newUser };
  },

  async updateUser(id, updates) {
    if (!this.isReady) return false;
    const { data, error } = await this.supabase.from('users').update(updates).eq('id', id).select().single();
    if (error) return false;
    return data;
  },

  async updateBalance(id, amount) {
    if (!this.isReady) return false;
    // Pega o saldo atual
    const user = await this.findUserById(id);
    if (!user) return false;
    
    const newBalance = parseFloat((parseFloat(user.balance) + amount).toFixed(2));
    return await this.updateUser(id, { balance: newBalance });
  },

  async getAllUsers() {
    if (!this.isReady) return [];
    const { data } = await this.supabase.from('users').select('*').order('created_at', { ascending: false });
    return data || [];
  },

  // TRANSACTIONS
  async addTransaction(data) {
    if (!this.isReady) return null;
    const tx = {
      id: "tx_" + Date.now() + "_" + Math.random().toString(36).substr(2, 5),
      ...data
    };
    const { error } = await this.supabase.from('transactions').insert([tx]);
    if (error) console.error("Error inserting transaction", error);
    return tx;
  },

  async getUserTransactions(userId) {
    if (!this.isReady) return [];
    const { data } = await this.supabase.from('transactions')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    return data || [];
  },

  async getAllTransactions() {
    if (!this.isReady) return [];
    const { data } = await this.supabase.from('transactions')
      .select('*')
      .order('created_at', { ascending: false });
    return data || [];
  },

  async updateTransaction(id, updates) {
    if (!this.isReady) return false;
    const { data, error } = await this.supabase.from('transactions')
      .update(updates)
      .eq('id', id)
      .select()
      .single();
    if (error) return false;
    return data;
  },

  // GAME SETTINGS
  async getGameSettings() {
    if (!this.isReady) return { winChance: 40, minBet: 1, maxBet: 100, multiplierWin: 2 };
    const { data } = await this.supabase.from('game_settings').select('*').eq('id', 1).single();
    return data || { winChance: 40, minBet: 1, maxBet: 100, multiplierWin: 2 };
  },

  async updateGameSettings(settings) {
    if (!this.isReady) return;
    await this.supabase.from('game_settings').update({
      win_chance: settings.winChance,
      min_bet: settings.minBet,
      max_bet: settings.maxBet,
      multiplier_win: settings.multiplierWin,
      jackpot_chance: settings.jackpotChance,
      jackpot_multiplier: settings.jackpotMultiplier
    }).eq('id', 1);
  },

  // PAGBANK CONFIG
  async getPagbankConfig() {
    // Nós migramos a chave real pro Vercel env, mas a config de frontend decide se exibe demo alert
    if (!this.isReady) return { apiKey: "managed_by_backend", environment: "sandbox" };
    // Apenas para não quebrar compatibilidade do frontend
    return { apiKey: "managed_by_backend", environment: "sandbox" };
  },

  async updatePagbankConfig(config) {
    // Configurações do PagBank agora são gerenciadas no backend Vercel (Variáveis de Ambiente)
    console.log("PagBank configs agora são Vars de Ambiente Vercel. Não editável pelo DB local.");
  },

  // AUTH
  async login(email, password) {
    if (!this.isReady) return { error: "Banco de dados indisponível" };
    const user = await this.findUser(email);
    if (!user) return { error: "Usuário não encontrado" };
    if (user.password !== password) return { error: "Senha incorreta" };
    return { user };
  },

  // STATS
  async getStats() {
    if (!this.isReady) return { totalUsers: 0, totalDeposits: 0, totalWithdrawals: 0, totalGames: 0, totalGamesWon: 0, totalRevenue: 0 };
    
    const users = await this.getAllUsers();
    const activeUsers = users.filter(u => u.role !== 'admin');
    
    const txs = await this.getAllTransactions();
    const deposits = txs.filter(t => t.type === 'deposit' && t.status === 'completed');
    const withdrawals = txs.filter(t => t.type === 'withdrawal' && t.status === 'completed');
    const games = txs.filter(t => t.type === 'game');
    const gamesWon = games.filter(t => t.game_result === 'win' || t.gameResult === 'win');

    const sumDeposits = deposits.reduce((s, t) => s + parseFloat(t.amount || 0), 0);
    const sumWithdrawals = withdrawals.reduce((s, t) => s + Math.abs(parseFloat(t.amount || 0)), 0);

    return {
      totalUsers: activeUsers.length,
      totalDeposits: sumDeposits,
      totalWithdrawals: sumWithdrawals,
      totalGames: games.length,
      totalGamesWon: gamesWon.length,
      totalRevenue: sumDeposits - sumWithdrawals
    };
  }
};

// Session manager (ainda pode usar sessionStorage para o ID atual)
const Session = {
  set(user) {
    sessionStorage.setItem("current_user", JSON.stringify({ id: user.id, role: user.role }));
  },
  get() {
    try {
      const s = sessionStorage.getItem("current_user");
      if (!s) return null;
      return JSON.parse(s); // Retorna só a ref basica {id, role}
    } catch { return null; }
  },
  async getFullUser() {
    const s = this.get();
    if (!s) return null;
    return await DB.findUserById(s.id);
  },
  clear() {
    sessionStorage.removeItem("current_user");
  },
  isAdmin() {
    const u = this.get();
    return u && u.role === "admin";
  }
};

// Esperar configuração global
window.addEventListener('DOMContentLoaded', () => {
  // DB será inicializado chamando DB.init() logo após carregar o script do Supabase no HTML.
});
