import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import sqlite3 from 'sqlite3';
import dotenv from 'dotenv';
import bcrypt from 'bcrypt';

dotenv.config();
function notify(type, payloadObj){
  const payload = JSON.stringify(payloadObj||{});
  return run(`INSERT INTO notifications (type,payload) VALUES (?,?)`, [type, payload]);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3000;
const ORIGIN = process.env.ORIGIN || `http://localhost:${PORT}`;

const app = express();
app.use(cors({ origin: ORIGIN, credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use(express.static(__dirname));

const dbPath = path.join(__dirname, 'db.sqlite');
const sqlite = sqlite3.verbose();
const db = new sqlite.Database(dbPath);

function run(sql, params=[]) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err){
      if(err) reject(err); else resolve(this);
    });
  });
}
function all(sql, params=[]) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, function(err, rows){
      if(err) reject(err); else resolve(rows);
    });
  });
}
function get(sql, params=[]) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, function(err, row){
      if(err) reject(err); else resolve(row);
    });
  });
}

async function init(){
  await run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin','tecnico','instructor'))
  );`);

  await run(`CREATE TABLE IF NOT EXISTS rooms (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    module TEXT NOT NULL,
    color TEXT DEFAULT '#22c55e',
    is_occupied INTEGER DEFAULT 0,
    occupied_by_user_id INTEGER
  );`);

  await run(`CREATE TABLE IF NOT EXISTS resources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    code TEXT,
    status TEXT DEFAULT 'activo',
    origin_room_id INTEGER
  );`);

  await run(`CREATE TABLE IF NOT EXISTS reservations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    start TEXT NOT NULL,
    end TEXT NOT NULL,
    status TEXT DEFAULT 'activa'
  );`);

  await run(`CREATE TABLE IF NOT EXISTS damages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    resource_id INTEGER NOT NULL,
    description TEXT NOT NULL,
    photo TEXT,
    status TEXT DEFAULT 'reportado'
  );`);
}
await init();

// ✅ Aulas
app.get('/api/aulas', async (req,res)=>{
  const rows = await all(`SELECT * FROM rooms ORDER BY id`);
  res.json(rows.map(r=>({
    id:r.id, nombre:r.name, modulo:r.module, color:r.color,
    estado: r.is_occupied ? 'Ocupada':'Libre'
  })));
});

// ✅ Recursos por aula (CORREGIDO)
app.get('/api/aulas/:id/recursos', async (req, res) => {
  try {
    const aulaId = Number(req.params.id);
    const rows = await all(`
      SELECT type AS tipo, code AS codigo, status AS estado
      FROM resources
      WHERE room_id = ?
    `, [aulaId]);
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ✅ Reservar aula (marca ocupada + notificación)
app.post('/api/reservas', async (req,res)=>{
  const { room_id, user_id, start, end } = req.body || {};
  if(!room_id || !user_id || !start || !end) return res.status(400).json({error:'Faltan datos'});
  await run(`INSERT INTO reservations (room_id,user_id,start,end,status) VALUES (?,?,?,?,?)`,[room_id,user_id,start,end,'activa']);
  await run(`UPDATE rooms SET is_occupied=1 WHERE id=?`, [room_id]);
  res.json({ok:true});
});

// ✅ Reserva activa (para mostrar "Reservada por Majo…")
app.get('/api/aulas/:id/reserva_activa', async (req,res)=>{
  const id = parseInt(req.params.id);
  const nowIso = new Date().toISOString();
  const row = await all(`
    SELECT u.name as usuario, r.start, r.end
    FROM reservations r
    LEFT JOIN users u ON u.id=r.user_id
    WHERE r.room_id=? AND r.status='activa' AND r.end >= ?
    ORDER BY r.id DESC LIMIT 1
  `,[id,nowIso]);
  if(row && row[0]) res.json({activa:true, por: row[0].usuario, inicio:row[0].start, fin:row[0].end});
  else res.json({activa:false});
});

app.listen(PORT, ()=> console.log("Servidor en " + PORT));
