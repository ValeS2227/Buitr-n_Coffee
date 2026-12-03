// Utilidad compartida por las pruebas del backend (NO es una prueba).
// Simula la cadena de consultas de Supabase:
//   supabase.from("tabla").select().eq().order()...single()/maybeSingle()
// Todos los métodos devuelven el mismo objeto, y al hacer `await` sobre la
// cadena se obtiene `resultado` ({ data, error }).
function crearQuery(resultado = { data: null, error: null }) {
  const query = {};
  [
    "select", "insert", "update", "delete", "upsert",
    "eq", "neq", "gt", "lt", "in", "ilike", "order", "limit",
  ].forEach((metodo) => {
    query[metodo] = jest.fn(() => query);
  });
  query.single = jest.fn(() => Promise.resolve(resultado));
  query.maybeSingle = jest.fn(() => Promise.resolve(resultado));
  query.then = (resolve, reject) => Promise.resolve(resultado).then(resolve, reject);
  return query;
}

module.exports = { crearQuery };
