// ----------------------
// Registrar Service Worker
// ----------------------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/service-worker.js')
      .then(reg => console.log('✅ SW registrado:', reg))
      .catch(err => console.error('❌ SW no registrado:', err));
  });
}

// ----------------------
// Splash Screen
// ----------------------
window.addEventListener('load', () => {
  const splash = document.getElementById('splash');
  const app = document.getElementById('app');
  setTimeout(() => {
    splash.style.display = 'none';
    app.style.display = 'flex';
  }, 1000);
});

// ----------------------
// Navegación
// ----------------------
document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.screen').forEach(s => s.style.display='none');
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    const target = btn.dataset.target;
    document.getElementById(target).style.display='block';
    btn.classList.add('active');
  });
});

// ----------------------
// Quiz
// ----------------------
const quizData = [
  { question: "¿Cuál es la capital de Francia?", answers: ["Madrid","París","Berlín","Roma"], correct:1 },
  { question: "¿Cuántos planetas hay en el sistema solar?", answers:["7","8","9","10"], correct:1 },
  { question: "¿Qué lenguaje usamos para construir páginas web?", answers:["Python","HTML/CSS/JS","C++","Java"], correct:1 }
];
let currentQuestion=0;
const questionEl = document.getElementById('question');
const answersEl = document.getElementById('answers');
const resultEl = document.getElementById('result');
const nextBtn = document.getElementById('nextBtn');
const restartBtn = document.getElementById('restartBtn');

function loadQuestion() {
  const q = quizData[currentQuestion];
  questionEl.textContent = q.question;
  answersEl.innerHTML = '';
  resultEl.textContent = '';
  nextBtn.style.display='none';
  restartBtn.style.display='none';

  q.answers.forEach((ans,idx)=>{
    const btn = document.createElement('button');
    btn.textContent=ans;
    btn.addEventListener('click',()=>{
      Array.from(answersEl.children).forEach(b=>b.disabled=true);
      if(idx===q.correct){ btn.style.backgroundColor='#4CAF50'; resultEl.textContent='✅ Correcto!'; }
      else { btn.style.backgroundColor='#F44336'; resultEl.textContent=`❌ Incorrecto! La respuesta correcta es: ${q.answers[q.correct]}`;}
      nextBtn.style.display='inline-block';
    });
    answersEl.appendChild(btn);
  });
}
nextBtn.addEventListener('click',()=>{
  currentQuestion++;
  if(currentQuestion>=quizData.length){
    questionEl.textContent="¡Quiz terminado!";
    answersEl.innerHTML='';
    resultEl.textContent='';
    nextBtn.style.display='none';
    restartBtn.style.display='inline-block';
  } else { loadQuestion(); }
});
restartBtn.addEventListener('click',()=>{currentQuestion=0; loadQuestion();});
loadQuestion();

// ----------------------
// IndexedDB Actividades
// ----------------------
let db;
const request = indexedDB.open('ActividadesDB',2);
request.onupgradeneeded = e => {
  db = e.target.result;
  if(!db.objectStoreNames.contains('actividades')){
    db.createObjectStore('actividades',{keyPath:'id',autoIncrement:true});
  }
};
request.onsuccess = e => { db = e.target.result; mostrarActividades(); };
request.onerror = e => console.error('❌ IndexedDB error',e);

// ----------------------
// Formulario Actividades
// ----------------------
const form = document.getElementById('activityForm');
form.addEventListener('submit', async e=>{
  e.preventDefault();
  const titulo=document.getElementById('title').value.trim();
  const descripcion=document.getElementById('description').value.trim();
  if(!titulo || !descripcion) return alert('Completa todos los campos');
  
  const nueva={titulo,descripcion,fecha:new Date().toLocaleString(),sincronizado:false};
  const tx=db.transaction('actividades','readwrite');
  tx.objectStore('actividades').add(nueva);
  tx.oncomplete=async ()=>{
    form.reset();
    mostrarActividades();

    // Background Sync si offline
    if(!navigator.onLine && 'serviceWorker' in navigator && 'SyncManager' in window){
      const reg = await navigator.serviceWorker.ready;
      await reg.sync.register('sync-activities');
      console.log('📡 Background Sync registrado: sync-activities');
    } else if(navigator.onLine){ enviarActividadesPendientes(); }
  };
});

// ----------------------
// Mostrar Actividades
// ----------------------
function mostrarActividades(){
  const list=document.getElementById('activityList');
  list.innerHTML='';
  const tx=db.transaction('actividades','readonly');
  const store=tx.objectStore('actividades');
  store.openCursor().onsuccess=e=>{
    const cursor=e.target.result;
    if(cursor){
      const li=document.createElement('li');
      li.textContent=`${cursor.value.titulo} - ${cursor.value.descripcion} (${cursor.value.fecha})`;
      if(!cursor.value.sincronizado) li.style.opacity='0.6';
      list.appendChild(li);
      cursor.continue();
    }
  };
}

// ----------------------
// Estado Online / Offline
// ----------------------
const statusEl=document.getElementById('status');
function actualizarEstado(){
  if(navigator.onLine){
    statusEl.textContent='🟢 Conectado';
    statusEl.style.color='green';
    enviarActividadesPendientes();
  } else {
    statusEl.textContent='🔴 Sin conexión';
    statusEl.style.color='red';
  }
}
window.addEventListener('online',actualizarEstado);
window.addEventListener('offline',actualizarEstado);
actualizarEstado();

// ----------------------
// Enviar Actividades Pendientes
// ----------------------
async function enviarActividadesPendientes(){
  const tx=db.transaction('actividades','readonly');
  const store=tx.objectStore('actividades');
  const pendientes=[];
  store.openCursor().onsuccess=async e=>{
    const cursor=e.target.result;
    if(cursor){
      if(!cursor.value.sincronizado) pendientes.push(cursor.value);
      cursor.continue();
    } else if(pendientes.length>0){
      try{
        const res = await fetch('http://localhost:3000/api/sync',{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify(pendientes)
        });
        if(res.ok){
          const tx2=db.transaction('actividades','readwrite');
          const store2=tx2.objectStore('actividades');
          pendientes.forEach(act=>{ act.sincronizado=true; store2.put(act); });
          tx2.oncomplete=mostrarActividades;
          console.log('✅ Actividades sincronizadas');
        }
      } catch(err){ console.error('❌ Error al enviar',err);}
    }
  };
}
// --- Solicitar permiso Push ---
async function solicitarPermisoPush() {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return;

  const permission = await Notification.requestPermission();
  if(permission !== 'granted') return console.log('❌ Permiso de notificaciones denegado');

  console.log('✅ Permiso de notificaciones concedido');
  subscribePush();
}

// --- Suscribirse a Push ---
async function subscribePush() {
  const reg = await navigator.serviceWorker.ready;
  const subscription = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array('TU_CLAVE_PUBLICA_VAPID')
  });
  console.log('✅ Suscripción Push:', subscription);

  // Enviar subscription al backend para guardar
  await fetch('http://localhost:3000/api/subscribe', {
    method: 'POST',
    body: JSON.stringify(subscription),
    headers: { 'Content-Type': 'application/json' }
  });
}

// --- Función auxiliar VAPID ---
function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/\-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map(c => c.charCodeAt(0)));
}

// Ejecutar al cargar app
solicitarPermisoPush();
