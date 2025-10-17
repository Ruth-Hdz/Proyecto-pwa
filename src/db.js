let db;

const request = indexedDB.open('ActividadesDB', 2);

request.onupgradeneeded = e => {
  db = e.target.result;
  if (!db.objectStoreNames.contains('actividades')) {
    db.createObjectStore('actividades', { keyPath: 'id', autoIncrement: true });
  }
};

request.onsuccess = e => {
  db = e.target.result;
  mostrarActividades();
  actualizarEstado(); // <- Solo aquí llamamos
};

request.onerror = e => console.error('Error IndexedDB:', e);
