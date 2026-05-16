const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Armazenamento
let brainrots = [];
let jobIds = {};

// Endpoint para receber dados do Roblox
app.post('/api/brainrot', (req, res) => {
    console.log("📡 Requisição recebida!");
    console.log("Body:", req.body);
    
    const { data } = req.body;
    
    if (!data) {
        return res.status(400).json({ error: 'Dados inválidos' });
    }
    
    const jobId = data.job_id;
    
    if (jobId) {
        if (!jobIds[jobId]) {
            jobIds[jobId] = {
                job_id: jobId,
                total: 0,
                primeiro: new Date().toISOString(),
                ultimo: new Date().toISOString()
            };
        }
        jobIds[jobId].total++;
        jobIds[jobId].ultimo = new Date().toISOString();
    }
    
    brainrots.push({
        ...data,
        recebido_em: new Date().toISOString()
    });
    
    console.log(`✅ Job ID recebida: ${jobId}`);
    res.json({ success: true, message: "Recebido!" });
});

// Endpoint para listar Job IDs
app.get('/api/jobs', (req, res) => {
    const lista = Object.values(jobIds);
    res.json(lista);
});

// Endpoint para listar Brainrots
app.get('/api/brainrots', (req, res) => {
    res.json(brainrots.slice(-50).reverse());
});

// Endpoint de estatísticas
app.get('/api/stats', (req, res) => {
    res.json({
        total_brainrots: brainrots.length,
        total_job_ids: Object.keys(jobIds).length,
        ultimo: brainrots[brainrots.length - 1] || null
    });
});

// Dashboard simples
app.get('/', (req, res) => {
    res.send(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>IA UTILITIES</title>
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <style>
                body { font-family: Arial; background: #0f0c29; color: white; padding: 20px; }
                h1 { color: #ff6b35; }
                .card { background: rgba(255,255,255,0.1); padding: 15px; margin: 10px 0; border-radius: 10px; }
                pre { background: #1a1a2e; padding: 10px; border-radius: 5px; overflow-x: auto; }
            </style>
        </head>
        <body>
            <h1>🧠 IA UTILITIES - Brainrot Scanner</h1>
            <div class="card">
                <h3>📊 Estatísticas</h3>
                <p>Total Brainrots: <strong id="total">0</strong></p>
                <p>Total Job IDs: <strong id="jobs">0</strong></p>
            </div>
            <div class="card">
                <h3>📋 Últimos Brainrots</h3>
                <pre id="dados">Nenhum dado ainda</pre>
            </div>
            <div class="card">
                <h3>🆔 Job IDs Recebidas</h3>
                <pre id="jobids">Nenhuma Job ID ainda</pre>
            </div>
            <script>
                async function atualizar() {
                    const stats = await fetch('/api/stats').then(r => r.json());
                    document.getElementById('total').innerText = stats.total_brainrots;
                    document.getElementById('jobs').innerText = stats.total_job_ids;
                    
                    const brainrots = await fetch('/api/brainrots').then(r => r.json());
                    document.getElementById('dados').innerText = JSON.stringify(brainrots.slice(-10), null, 2);
                    
                    const jobs = await fetch('/api/jobs').then(r => r.json());
                    document.getElementById('jobids').innerText = JSON.stringify(jobs.slice(-10), null, 2);
                }
                atualizar();
                setInterval(atualizar, 5000);
            </script>
        </body>
        </html>
    `);
});

// Iniciar servidor
app.listen(PORT, '0.0.0.0', () => {
    console.log('='.repeat(50));
    console.log('🧠 IA UTILITIES API RODANDO');
    console.log('='.repeat(50));
    console.log(`🚀 Porta: ${PORT}`);
    console.log(`📡 Endpoint: /api/brainrot`);
    console.log(`📊 Dashboard: /`);
    console.log('='.repeat(50));
});
