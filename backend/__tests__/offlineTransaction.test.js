describe("transaction context", () => {
  const makeConnection = () => ({
    beginTransaction: jest.fn().mockResolvedValue(undefined),
    query: jest.fn().mockResolvedValue([{ affectedRows: 1 }, []]),
    commit: jest.fn().mockResolvedValue(undefined),
    rollback: jest.fn().mockResolvedValue(undefined),
    release: jest.fn(),
  });

  beforeEach(() => jest.resetModules());

  test("nested writes share one connection and one commit", async () => {
    const connection = makeConnection();
    jest.doMock("../db", () => ({
      promise: () => ({ getConnection: jest.fn().mockResolvedValue(connection) }),
    }));
    const query = require("../libs/dbQuery");
    const { withTransaction } = require("../libs/transaction");

    await withTransaction(async () => {
      await query("INSERT INTO sales VALUES (?)", [1]);
      await withTransaction(() => query("INSERT INTO invoices VALUES (?)", [1]));
    });

    expect(connection.beginTransaction).toHaveBeenCalledTimes(1);
    expect(connection.query).toHaveBeenCalledTimes(2);
    expect(connection.commit).toHaveBeenCalledTimes(1);
    expect(connection.rollback).not.toHaveBeenCalled();
    expect(connection.release).toHaveBeenCalledTimes(1);
  });

  test("a failed write rolls back and releases the transaction", async () => {
    const connection = makeConnection();
    connection.query.mockRejectedValueOnce(new Error("simulated insert failure"));
    jest.doMock("../db", () => ({
      promise: () => ({ getConnection: jest.fn().mockResolvedValue(connection) }),
    }));
    const query = require("../libs/dbQuery");
    const { withTransaction } = require("../libs/transaction");

    await expect(withTransaction(() => query("INSERT INTO sales VALUES (?)", [1]))).rejects.toThrow("simulated insert failure");
    expect(connection.commit).not.toHaveBeenCalled();
    expect(connection.rollback).toHaveBeenCalledTimes(1);
    expect(connection.release).toHaveBeenCalledTimes(1);
  });
});
