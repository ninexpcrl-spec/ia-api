const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;

const API_SECRET = "sua-chave-secreta-aqui";

app.use(cors());
app.use(express.json());

// ================================================================
// BANCO DE DADOS
// ================================================================
let brainrots = [];
let jobIds = {};

// Configurações
const MIN_VALOR_PARA_SALVAR = 1000000; // 1M
const MAX_JOB_HISTORY = 500;

// ================================================================
// FUNÇÕES
// ================================================================
function formatarValor(valor) {
    if (valor >= 1e12) return (valor/1e12).toFixed(1) + 'T';
    if (valor >= 1e9) return (valor/1e9).toFixed(1) + 'B';
    if (valor >= 1e6) return (valor/1e6).toFixed(1) + 'M';
    if (valor >= 1e3) return (valor/1e3).toFixed(1) + 'K';
    return valor.toString();
}

function isJobIdGood(jobId) {
    const job = jobIds[jobId];
    if (!job) return false;
    
    const temBrainrotValioso = job.melhorValor >= 5000000;
    const temMaisDeUm = job.totalBrainrots >= 1;
    const naoExpirada = (Date.now() - job.timestamp) < 3600000; // 1 hora
    
    return temBrainrotValioso && temMaisDeUm && naoExpirada;
}

function calcularScore(jobId) {
    const job = jobIds[jobId];
    if (!job) return 0;
    
    let score = 0;
    score += Math.min(job.totalBrainrots * 10, 40);
    score += Math.min((job.melhorValor / 5000000) * 30, 30);
    score += job.brainrots.filter(b => b.valor_raw > 10000000).length * 10;
    
    return Math.min(score, 100);
}

function updateJobId(jobId, brainrot) {
    if (!jobIds[jobId]) {
        jobIds[jobId] = {
            jobId: jobId,
            totalBrainrots: 0,
            melhorValor: 0,
            melhorBrainrot: null,
            brainrots: [],
            timestamp: Date.now(),
            score: 0
        };
    }
    
    const job = jobIds[jobId];
    job.totalBrainrots++;
    job.brainrots.push(brainrot);
    job.ultimaAtividade = Date.now();
    
    if (brainrot.valor_raw > job.melhorValor) {
        job.melhorValor = brainrot.valor_raw;
        job.melhorBrainrot = brainrot;
    }
    
    job.score = calcularScore(jobId);
    
    return job;
}

// ================================================================
// ENDPOINTS DA API
// ================================================================
app.post('/api/brainrot', (req, res) => {
    const { secret, data } = req.body;
    
    if (secret !== API_SECRET) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    
    if (data.valor_raw < MIN_VALOR_PARA_SALVAR) {
        return res.json({ success: false, reason: "valor_baixo" });
    }
    
    const brainrot = {
        id: brainrots.length + 1,
        ...data,
        recebido_em: new Date().toISOString()
    };
    
    brainrots.push(brainrot);
    updateJobId(data.servidor, brainrot);
    
    console.log(`🎯 ${brainrot.nome} - ${brainrot.valor}`);
    
    res.json({ success: true });
});

// Deletar Job ID
app.delete('/api/job/:jobId', (req, res) => {
    const jobId = req.params.jobId;
    
    if (jobIds[jobId]) {
        delete jobIds[jobId];
        console.log(`🗑️ Job ID removida: ${jobId}`);
        res.json({ success: true, message: "Job ID removida" });
    } else {
        res.json({ success: false, message: "Job ID não encontrada" });
    }
});

// Deletar Brainrot
app.delete('/api/brainrot/:id', (req, res) => {
    const id = parseInt(req.params.id);
    const index = brainrots.findIndex(b => b.id === id);
    
    if (index !== -1) {
        brainrots.splice(index, 1);
        res.json({ success: true, message: "Brainrot removido" });
    } else {
        res.json({ success: false, message: "Brainrot não encontrado" });
    }
});

// Limpar todas Job IDs ruins
app.post('/api/clean', (req, res) => {
    const antes = Object.keys(jobIds).length;
    
    for (const [jobId, job] of Object.entries(jobIds)) {
        if (!isJobIdGood(jobId) || job.totalBrainrots === 0) {
            delete jobIds[jobId];
        }
    }
    
    const depois = Object.keys(jobIds).length;
    res.json({ antes, depois, removidas: antes - depois });
});

// Limpar todos brainrots
app.post('/api/clear-all', (req, res) => {
    brainrots = [];
    jobIds = {};
    res.json({ success: true, message: "Todos os dados foram limpos" });
});

// Obter dados
app.get('/api/jobs', (req, res) => {
    const apenasBoas = req.query.boas === 'true';
    let jobs = Object.values(jobIds);
    
    if (apenasBoas) {
        jobs = jobs.filter(job => isJobIdGood(job.jobId));
    }
    
    jobs.sort((a, b) => b.score - a.score);
    
    res.json(jobs.map(job => ({
        ...job,
        is_good: isJobIdGood(job.jobId),
        melhor_valor_formatado: formatarValor(job.melhorValor)
    })));
});

app.get('/api/brainrots', (req, res) => {
    const limit = parseInt(req.query.limit) || 100;
    const brainrotsList = [...brainrots].reverse().slice(0, limit);
    
    res.json(brainrotsList.map(b => ({
        ...b,
        valor_formatado: formatarValor(b.valor_raw)
    })));
});

app.get('/api/stats', (req, res) => {
    const totalJobs = Object.keys(jobIds).length;
    const boasJobs = Object.values(jobIds).filter(job => isJobIdGood(job.jobId)).length;
    const totalValor = brainrots.reduce((sum, b) => sum + (b.valor_raw || 0), 0);
    
    res.json({
        total_brainrots: brainrots.length,
        total_job_ids: totalJobs,
        job_ids_boas: boasJobs,
        job_ids_ruins: totalJobs - boasJobs,
        taxa_aprovacao: totalJobs > 0 ? ((boasJobs / totalJobs) * 100).toFixed(1) : 0,
        valor_total: formatarValor(totalValor),
        maior_valor: brainrots.length > 0 ? formatarValor(Math.max(...brainrots.map(b => b.valor_raw || 0))) : 0
    });
});

// ================================================================
// DASHBOARD HTML COMPLETO
// ================================================================
app.get('/', (req, res) => {
    res.send(`
<!DOCTYPE html>
<html>
<head>
    <title>IA UTILITIES - Brainrot Manager</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        
        body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            background: linear-gradient(135deg, #0f0c29 0%, #302b63 50%, #24243e 100%);
            color: #fff;
            min-height: 100vh;
        }
        
        .container {
            max-width: 1400px;
            margin: 0 auto;
            padding: 20px;
        }
        
        /* Header */
        .header {
            text-align: center;
            margin-bottom: 30px;
        }
        
        .header h1 {
            font-size: 2.5em;
            margin-bottom: 10px;
        }
        
        .header h1 span {
            color: #ff6b35;
        }
        
        .header p {
            opacity: 0.8;
        }
        
        /* Stats Cards */
        .stats-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
            gap: 20px;
            margin-bottom: 30px;
        }
        
        .stat-card {
            background: rgba(255,255,255,0.1);
            border-radius: 15px;
            padding: 20px;
            text-align: center;
            backdrop-filter: blur(10px);
            transition: transform 0.3s;
        }
        
        .stat-card:hover {
            transform: translateY(-5px);
        }
        
        .stat-card h3 {
            font-size: 0.85em;
            opacity: 0.8;
            margin-bottom: 10px;
        }
        
        .stat-card .value {
            font-size: 1.8em;
            font-weight: bold;
            color: #ff6b35;
        }
        
        .stat-card .value.good {
            color: #00ff88;
        }
        
        .stat-card .value.bad {
            color: #ff4444;
        }
        
        /* Tabs */
        .tabs {
            display: flex;
            gap: 10px;
            margin-bottom: 20px;
            flex-wrap: wrap;
        }
        
        .tab-btn {
            background: rgba(255,255,255,0.1);
            border: none;
            color: white;
            padding: 12px 24px;
            border-radius: 30px;
            cursor: pointer;
            font-size: 1em;
            transition: all 0.3s;
        }
        
        .tab-btn:hover {
            background: rgba(255,255,255,0.2);
        }
        
        .tab-btn.active {
            background: #ff6b35;
        }
        
        /* Action Buttons */
        .action-buttons {
            display: flex;
            gap: 10px;
            margin-bottom: 20px;
            flex-wrap: wrap;
        }
        
        .btn {
            background: rgba(255,255,255,0.1);
            border: none;
            color: white;
            padding: 8px 16px;
            border-radius: 8px;
            cursor: pointer;
            transition: all 0.3s;
        }
        
        .btn:hover {
            background: rgba(255,255,255,0.2);
        }
        
        .btn-danger {
            background: rgba(255,68,68,0.3);
        }
        
        .btn-danger:hover {
            background: rgba(255,68,68,0.5);
        }
        
        .btn-success {
            background: rgba(0,255,136,0.3);
        }
        
        .btn-success:hover {
            background: rgba(0,255,136,0.5);
        }
        
        /* Tables */
        .table-container {
            background: rgba(255,255,255,0.05);
            border-radius: 15px;
            overflow: hidden;
        }
        
        table {
            width: 100%;
            border-collapse: collapse;
        }
        
        th, td {
            padding: 15px;
            text-align: left;
            border-bottom: 1px solid rgba(255,255,255,0.1);
        }
        
        th {
            background: rgba(0,0,0,0.3);
            font-weight: bold;
            color: #ff6b35;
        }
        
        tr:hover {
            background: rgba(255,255,255,0.05);
        }
        
        .badge-good {
            background: rgba(0,255,136,0.2);
            color: #00ff88;
            padding: 4px 8px;
            border-radius: 20px;
            font-size: 0.8em;
        }
        
        .badge-bad {
            background: rgba(255,68,68,0.2);
            color: #ff4444;
            padding: 4px 8px;
            border-radius: 20px;
            font-size: 0.8em;
        }
        
        .delete-btn {
            background: rgba(255,68,68,0.3);
            border: none;
            color: white;
            padding: 5px 10px;
            border-radius: 5px;
            cursor: pointer;
        }
        
        .delete-btn:hover {
            background: rgba(255,68,68,0.6);
        }
        
        .score {
            font-weight: bold;
        }
        
        .score-high { color: #00ff88; }
        .score-mid { color: #ffaa00; }
        .score-low { color: #ff4444; }
        
        .refresh-btn {
            background: #ff6b35;
            border: none;
            color: white;
            padding: 10px 20px;
            border-radius: 8px;
            cursor: pointer;
            margin-bottom: 20px;
        }
        
        .tab-content {
            display: none;
        }
        
        .tab-content.active {
            display: block;
        }
        
        @media (max-width: 768px) {
            th, td {
                padding: 8px;
                font-size: 0.8em;
            }
            
            .stats-grid {
                grid-template-columns: repeat(2, 1fr);
            }
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🧠 <span>IA UTILITIES</span> - Brainrot Manager</h1>
            <p>Gerencie seus brainrots e Job IDs</p>
        </div>
        
        <div class="stats-grid" id="stats"></div>
        
        <div class="action-buttons">
            <button class="btn btn-success" onclick="limparRuins()">🧹 Limpar Job IDs Ruins</button>
            <button class="btn btn-danger" onclick="limparTudo()">⚠️ Limpar Todos os Dados</button>
            <button class="refresh-btn" onclick="carregarTudo()">🔄 Atualizar</button>
        </div>
        
        <div class="tabs">
            <button class="tab-btn active" onclick="mudarTab('jobs')">📊 Job IDs</button>
            <button class="tab-btn" onclick="mudarTab('jobs-boas')">✅ Apenas Boas</button>
            <button class="tab-btn" onclick="mudarTab('brainrots')">🧠 Brainrots</button>
        </div>
        
        <div id="tab-jobs" class="tab-content active">
            <div class="table-container">
                <table>
                    <thead>
                        <tr><th>Job ID</th><th>Score</th><th>Status</th><th>Brainrots</th><th>Melhor Valor</th><th>Melhor Brainrot</th><th>Ações</th></tr>
                    </thead>
                    <tbody id="jobs-list"></tbody>
                </table>
            </div>
        </div>
        
        <div id="tab-jobs-boas" class="tab-content">
            <div class="table-container">
                <table>
                    <thead>
                        <tr><th>Job ID</th><th>Score</th><th>Brainrots</th><th>Melhor Valor</th><th>Melhor Brainrot</th><th>Ações</th></tr>
                    </thead>
                    <tbody id="jobs-boas-list"></tbody>
                </table>
            </div>
        </div>
        
        <div id="tab-brainrots" class="tab-content">
            <div class="table-container">
                <table>
                    <thead>
                        <tr><th>Nome</th><th>Valor</th><th>Job ID</th><th>Data/Hora</th><th>Ações</th></tr>
                    </thead>
                    <tbody id="brainrots-list"></tbody>
                </table>
            </div>
        </div>
    </div>
    
    <script>
        async function carregarStats() {
            const res = await fetch('/api/stats');
            const stats = await res.json();
            
            document.getElementById('stats').innerHTML = \`
                <div class="stat-card"><h3>🧠 Total Brainrots</h3><div class="value">\${stats.total_brainrots}</div></div>
                <div class="stat-card"><h3>📊 Total Job IDs</h3><div class="value">\${stats.total_job_ids}</div></div>
                <div class="stat-card"><h3>✅ Job IDs Boas</h3><div class="value good">\${stats.job_ids_boas}</div></div>
                <div class="stat-card"><h3>❌ Job IDs Ruins</h3><div class="value bad">\${stats.job_ids_ruins}</div></div>
                <div class="stat-card"><h3>📈 Taxa Aprovação</h3><div class="value">\${stats.taxa_aprovacao}%</div></div>
                <div class="stat-card"><h3>💰 Valor Total</h3><div class="value">\${stats.valor_total}</div></div>
            \`;
        }
        
        async function carregarJobs(todas = true) {
            const url = todas ? '/api/jobs' : '/api/jobs?boas=true';
            const res = await fetch(url);
            const jobs = await res.json();
            
            const container = todas ? 'jobs-list' : 'jobs-boas-list';
            const html = jobs.map(job => {
                let scoreClass = '';
                if (job.score >= 70) scoreClass = 'score-high';
                else if (job.score >= 40) scoreClass = 'score-mid';
                else scoreClass = 'score-low';
                
                return \`
                    <tr>
                        <td><code>\${job.jobId.substring(0, 30)}...</code></td>
                        <td class="score \${scoreClass}">\${job.score}/100</td>
                        <td><span class="badge-\${job.is_good ? 'good' : 'bad'}">\${job.is_good ? '✅ BOA' : '❌ RUIM'}</span></td>
                        <td>\${job.totalBrainrots}</td>
                        <td>\${job.melhor_valor_formatado}</td>
                        <td>\${job.melhorBrainrot?.nome || '-'}</td>
                        <td><button class="delete-btn" onclick="deletarJob('\${job.jobId}')">🗑️</button></td>
                    </tr>
                \`;
            }).join('');
            
            document.getElementById(container).innerHTML = html || '<tr><td colspan="7">Nenhuma Job ID encontrada</td></tr>';
        }
        
        async function carregarBrainrots() {
            const res = await fetch('/api/brainrots');
            const brainrots = await res.json();
            
            const html = brainrots.map(b => \`
                <tr>
                    <td><strong>🧠 \${b.nome}</strong></td>
                    <td style="color:#ff6b35">💰 \${b.valor}</td>
                    <td><code>\${b.servidor?.substring(0, 20)}...</code></td>
                    <td>\${new Date(b.recebido_em).toLocaleString()}</td>
                    <td><button class="delete-btn" onclick="deletarBrainrot(\${b.id})">🗑️</button></td>
                </tr>
            \`).join('');
            
            document.getElementById('brainrots-list').innerHTML = html || '<tr><td colspan="5">Nenhum brainrot encontrado</td></tr>';
        }
        
        async function deletarJob(jobId) {
            if(confirm('Tem certeza que quer deletar esta Job ID?')) {
                await fetch(\`/api/job/\${jobId}\`, { method: 'DELETE' });
                carregarTudo();
            }
        }
        
        async function deletarBrainrot(id) {
            if(confirm('Tem certeza que quer deletar este brainrot?')) {
                await fetch(\`/api/brainrot/\${id}\`, { method: 'DELETE' });
                carregarTudo();
            }
        }
        
        async function limparRuins() {
            if(confirm('Limpar todas as Job IDs ruins?')) {
                await fetch('/api/clean', { method: 'POST' });
                carregarTudo();
            }
        }
        
        async function limparTudo() {
            if(confirm('⚠️ ISSO VAI APAGAR TODOS OS DADOS! Tem certeza?')) {
                await fetch('/api/clear-all', { method: 'POST' });
                carregarTudo();
            }
        }
        
        function mudarTab(tab) {
            document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            
            if(tab === 'jobs') {
                document.getElementById('tab-jobs').classList.add('active');
                document.querySelector('.tabs button:first-child').classList.add('active');
                carregarJobs(true);
            } else if(tab === 'jobs-boas') {
                document.getElementById('tab-jobs-boas').classList.add('active');
                document.querySelector('.tabs button:nth-child(2)').classList.add('active');
                carregarJobs(false);
            } else if(tab === 'brainrots') {
                document.getElementById('tab-brainrots').classList.add('active');
                document.querySelector('.tabs button:nth-child(3)').classList.add('active');
                carregarBrainrots();
            }
        }
        
        async function carregarTudo() {
            await carregarStats();
            const tabAtiva = document.querySelector('.tab-content.active').id;
            if(tabAtiva === 'tab-jobs') {
                carregarJobs(true);
            } else if(tabAtiva === 'tab-jobs-boas') {
                carregarJobs(false);
            } else if(tabAtiva === 'tab-brainrots') {
                carregarBrainrots();
            }
        }
        
        carregarTudo();
        setInterval(carregarTudo, 10000);
    </script>
</body>
</html>
    `);
});

// ================================================================
// INICIAR SERVIDOR
// ================================================================
app.listen(PORT, '0.0.0.0', () => {
    console.log('='.repeat(50));
    console.log('🧠 IA UTILITIES - Brainrot Manager');
    console.log('='.repeat(50));
    console.log(`🚀 API: http://localhost:${PORT}`);
    console.log(`📊 Dashboard: http://localhost:${PORT}`);
    console.log('');
    console.log('Funcionalidades:');
    console.log('  ✅ Aba de Job IDs (todas)');
    console.log('  ✅ Aba de Job IDs boas apenas');
    console.log('  ✅ Aba de Brainrots');
    console.log('  ✅ Botão para limpar Job IDs ruins');
    console.log('  ✅ Botão para limpar todos os dados');
    console.log('  ✅ Deletar individualmente');
    console.log('='.repeat(50));
});