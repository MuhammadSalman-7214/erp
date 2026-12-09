const db = require("../db");
const { AsyncLocalStorage } = require("async_hooks");

const transactionContext = new AsyncLocalStorage();

const query = (sql, values = []) =>
  new Promise((resolve, reject) => {
    const executor = transactionContext.getStore() || db;
    if (executor !== db) {
      executor(sql, values).then(resolve, reject);
      return;
    }
    const runQuery = db.query.bind(db);
    runQuery(sql, values, (err, result) => {
      if (err) {
        return reject(err);
      }
      resolve(result);
    });
  });

query.withTransactionContext = (executor, work) =>
  transactionContext.run(executor, work);
query.getTransactionContext = () => transactionContext.getStore() || null;

module.exports = query;
