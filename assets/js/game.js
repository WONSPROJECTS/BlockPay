// =====================================================
// BLOCKPAY TETRIS ENGINE
// Jogo de Tetris vinculado a apostas
// =====================================================

const TETROMINOS = {
  'I': { shape: [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], color: '#00f0f0' },
  'J': { shape: [[1,0,0],[1,1,1],[0,0,0]], color: '#0000f0' },
  'L': { shape: [[0,0,1],[1,1,1],[0,0,0]], color: '#f0a000' },
  'O': { shape: [[1,1],[1,1]], color: '#f0f000' },
  'S': { shape: [[0,1,1],[1,1,0],[0,0,0]], color: '#00f000' },
  'Z': { shape: [[1,1,0],[0,1,1],[0,0,0]], color: '#f00000' },
  'T': { shape: [[0,1,0],[1,1,1],[0,0,0]], color: '#a000f0' }
};

const COLS = 10;
const ROWS = 20;
const BLOCK_SIZE = 24;

const GameEngine = {
  state: "idle", // idle, running, gameover
  betAmount: 0,
  profit: 0,
  linesCleared: 0,
  userId: null,
  betTxId: null,
  
  canvas: null,
  ctx: null,
  grid: [],
  currentPiece: null,
  dropCounter: 0,
  dropInterval: 800, // milisegundos
  lastTime: 0,
  animFrame: null,

  init(ctx, canvas) {
    this.ctx = ctx;
    this.canvas = canvas;
    this.resetGrid();
    this.draw();
  },

  resetGrid() {
    this.grid = Array.from({length: ROWS}, () => Array(COLS).fill(0));
  },

  getRandomPiece() {
    const keys = Object.keys(TETROMINOS);
    const randKey = keys[Math.floor(Math.random() * keys.length)];
    const matrix = TETROMINOS[randKey].shape;
    return {
      matrix,
      name: randKey,
      color: TETROMINOS[randKey].color,
      x: Math.floor(COLS / 2) - Math.floor(matrix[0].length / 2),
      y: 0
    };
  },

  async start(userId, betAmount) {
    if (this.state === "running") return { error: "Jogo em andamento" };

    const user = await DB.findUserById(userId);
    if (!user) return { error: "Usuário não encontrado" };

    if (betAmount < 1) return { error: `Aposta mínima: R$ 1.00` };
    if (user.balance < betAmount) return { error: "Saldo insuficiente" };

    // Debita aposta
    await DB.updateBalance(userId, -betAmount);

    const tx = await DB.addTransaction({
      user_id: userId,
      type: "game",
      subtype: "bet",
      amount: -betAmount,
      description: `Aposta Tetris BlockPay: R$ ${betAmount.toFixed(2)}`,
      status: "pending"
    });

    this.betAmount = parseFloat(betAmount);
    this.betTxId = tx.id;
    this.userId = userId;
    this.profit = 0;
    this.linesCleared = 0;
    this.dropInterval = 800;
    this.state = "running";
    this.resetGrid();
    this.currentPiece = this.getRandomPiece();

    document.getElementById('scoreLines').textContent = '0';
    document.getElementById('scoreProfit').textContent = 'R$ 0,00';
    document.getElementById('gameOverlay').style.display = 'none';

    this.lastTime = 0;
    this.animFrame = requestAnimationFrame((time) => this.update(time));

    return { success: true };
  },

  async gameOver() {
    this.state = "gameover";
    cancelAnimationFrame(this.animFrame);
    
    document.getElementById('gameOverlay').innerHTML = `
      <h2 style="color:var(--red); margin-bottom:10px;">FIM DE JOGO</h2>
      <p style="font-size:14px; color:#fff;">Lucro: R$ ${this.profit.toFixed(2).replace('.',',')}</p>
    `;
    document.getElementById('gameOverlay').style.display = 'flex';
    document.getElementById('gameBtn').disabled = false;
    document.getElementById('gameBtn').innerHTML = `<i class="bi bi-play-fill"></i> Jogar Novamente`;

    // Atualiza Stats no DB
    const u = await DB.findUserById(this.userId);
    await DB.updateUser(this.userId, { 
      total_games_played: (u.total_games_played || 0) + 1,
      total_games_won: (u.total_games_won || 0) + this.linesCleared 
    });

    await DB.updateTransaction(this.betTxId, {
      status: "completed",
      game_result: this.profit > 0 ? "win" : "loss",
      win_amount: this.profit,
      description: `Tetris BlockPay: ${this.linesCleared} linhas = R$ ${this.profit.toFixed(2)}`
    });

    await updateUI(); // de dashboard.html
  },

  update(time = 0) {
    if (this.state !== "running") return;
    const deltaTime = time - this.lastTime;
    this.lastTime = time;

    this.dropCounter += deltaTime;
    if (this.dropCounter > this.dropInterval) {
      this.drop();
    }

    this.draw();
    this.animFrame = requestAnimationFrame((t) => this.update(t));
  },

  draw() {
    // Fundo
    this.ctx.fillStyle = 'rgba(0, 0, 0, 0.9)';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // Grid Salvo
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (this.grid[r][c]) {
          this.drawBlock(c, r, this.grid[r][c]);
        }
      }
    }

    // Peça Atual
    if (this.currentPiece) {
      const { matrix, x, y, color } = this.currentPiece;
      for (let r = 0; r < matrix.length; r++) {
        for (let c = 0; c < matrix[r].length; c++) {
          if (matrix[r][c]) {
            this.drawBlock(x + c, y + r, color);
          }
        }
      }
    }

    // Grelha
    this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    this.ctx.lineWidth = 1;
    for (let r = 0; r <= ROWS; r++) {
      this.ctx.beginPath(); this.ctx.moveTo(0, r * BLOCK_SIZE); this.ctx.lineTo(this.canvas.width, r * BLOCK_SIZE); this.ctx.stroke();
    }
    for (let c = 0; c <= COLS; c++) {
      this.ctx.beginPath(); this.ctx.moveTo(c * BLOCK_SIZE, 0); this.ctx.lineTo(c * BLOCK_SIZE, this.canvas.height); this.ctx.stroke();
    }
  },

  drawBlock(x, y, color) {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x * BLOCK_SIZE, y * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
    this.ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    this.ctx.strokeRect(x * BLOCK_SIZE, y * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
    
    // Brilho fake 3D
    this.ctx.fillStyle = 'rgba(255,255,255,0.2)';
    this.ctx.fillRect(x * BLOCK_SIZE, y * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE/3);
  },

  collide(matrix, x, y) {
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix[r].length; c++) {
        if (!matrix[r][c]) continue;
        const newX = x + c;
        const newY = y + r;
        if (newX < 0 || newX >= COLS || newY >= ROWS || (newY >= 0 && this.grid[newY][newX])) {
          return true;
        }
      }
    }
    return false;
  },

  merge() {
    const { matrix, x, y, color } = this.currentPiece;
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix[r].length; c++) {
        if (matrix[r][c]) {
          if (y + r < 0) {
            // Game over, bateu no teto
            return false; 
          }
          this.grid[y + r][x + c] = color;
        }
      }
    }
    return true;
  },

  rotateMatrix(matrix) {
    const N = matrix.length;
    const res = Array.from({length: N}, () => Array(N).fill(0));
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        res[c][N - 1 - r] = matrix[r][c];
      }
    }
    return res;
  },

  drop() {
    this.dropCounter = 0;
    this.currentPiece.y++;
    if (this.collide(this.currentPiece.matrix, this.currentPiece.x, this.currentPiece.y)) {
      this.currentPiece.y--;
      const survived = this.merge();
      if (!survived) {
        this.gameOver();
        return;
      }
      this.clearLines();
      this.currentPiece = this.getRandomPiece();
      if (this.collide(this.currentPiece.matrix, this.currentPiece.x, this.currentPiece.y)) {
        this.gameOver(); // Spawn collides = insta death
      }
    }
  },

  moveLeft() {
    if(this.state !== 'running') return;
    this.currentPiece.x--;
    if (this.collide(this.currentPiece.matrix, this.currentPiece.x, this.currentPiece.y)) {
      this.currentPiece.x++;
    }
  },

  moveRight() {
    if(this.state !== 'running') return;
    this.currentPiece.x++;
    if (this.collide(this.currentPiece.matrix, this.currentPiece.x, this.currentPiece.y)) {
      this.currentPiece.x--;
    }
  },

  rotate() {
    if(this.state !== 'running') return;
    const oldMatrix = this.currentPiece.matrix;
    this.currentPiece.matrix = this.rotateMatrix(this.currentPiece.matrix);
    if (this.collide(this.currentPiece.matrix, this.currentPiece.x, this.currentPiece.y)) {
      this.currentPiece.matrix = oldMatrix; // Undo info boundary
    }
  },

  async clearLines() {
    let linesCounter = 0;
    for (let r = ROWS - 1; r >= 0; r--) {
      let isFull = true;
      for (let c = 0; c < COLS; c++) {
        if (!this.grid[r][c]) {
          isFull = false; break;
        }
      }
      if (isFull) {
        this.grid.splice(r, 1);
        this.grid.unshift(Array(COLS).fill(0));
        linesCounter++;
        r++; // Checar essa linha dnv que desceu
      }
    }

    if (linesCounter > 0) {
      this.linesCleared += linesCounter;
      document.getElementById('scoreLines').textContent = this.linesCleared;
      
      let mult = 0;
      if(linesCounter === 1) mult = 0.5;
      if(linesCounter === 2) mult = 1.0;
      if(linesCounter === 3) mult = 2.0;
      if(linesCounter >= 4) mult = 5.0; // Tetris!

      const gain = this.betAmount * mult;
      this.profit += gain;
      document.getElementById('scoreProfit').textContent = 'R$ ' + this.profit.toFixed(2).replace('.',',');

      // Acelera o jogo de leve
      if (this.dropInterval > 200) this.dropInterval -= 20 * linesCounter;

      // Adiciona saldo na hora
      await DB.updateBalance(this.userId, gain);
      showToast(`🏆 +R$ ${gain.toFixed(2).replace('.',',')} (${linesCounter} linha${linesCounter>1?'s':''})!`, 'success');
      await updateUI();
    }
  }
};

// Controls Hook
document.addEventListener('keydown', e => {
  if (GameEngine.state !== 'running') return;
  if (e.key === 'ArrowLeft') GameEngine.moveLeft();
  if (e.key === 'ArrowRight') GameEngine.moveRight();
  if (e.key === 'ArrowDown') GameEngine.drop();
  if (e.key === 'ArrowUp') GameEngine.rotate();
});

// Setup Initial Canvas no Dashboard
function setupGame() {
  const canvas = document.getElementById('tetrisCanvas');
  if(!canvas) return;
  const ctx = canvas.getContext('2d');
  GameEngine.init(ctx, canvas);
}

function setBet(v) { document.getElementById('betAmount').value = v; }

async function handleGameBtn() {
  if (GameEngine.state === 'running') return;
  
  const bet = parseFloat(document.getElementById('betAmount').value);
  const btn = document.getElementById('gameBtn');
  
  btn.disabled = true;
  btn.innerHTML = 'Carregando...';

  const result = await GameEngine.start(currentUser.id, bet);
  
  if (result && result.error) {
    showToast(result.error, 'error');
    btn.disabled = false;
    btn.innerHTML = '<i class="bi bi-play-fill"></i> Jogar Tetris';
    return;
  }
  
  btn.innerHTML = '<i class="bi bi-joystick"></i> Jogando...';
  await updateUI();
}
