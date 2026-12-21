# Repositories

Routes only ever call `repositories/index.js`. The driver is chosen with `DB_DRIVER`
(`json` today). Every method is `async`, returns plain objects, and takes `userId` where relevant.

```
users:    findByEmail(email) · findById(id) · create({email, passwordHash}) · updatePassword(id, passwordHash)
resets:   createResetToken(userId, tokenHash, expiresAt) · consumeResetToken(tokenHash) -> userId | null
subjects: list(userId) · get(userId, id) · save(userId, subject) · remove(userId, id)
tasks:    list(userId) · save(userId, task) · toggle(userId, id) · remove(userId, id)
goals:    list(userId) · save(userId, goal) · remove(userId, id)
plus:     driver (string) · ping() -> boolean
```

Contract details a new driver must keep:
- `save` creates when the id is unknown, updates when it belongs to the user, and returns `null` for another user's id (routes turn that into 404).
- `subjects.remove` removes the subject's goals and sets its tasks' `subjectId` to `''` (NULL in SQL, mapped back to `''`).
- `goals.save` throws an error with `status = 409` ("This subject already has a goal.") on a duplicate subject goal.
- `users.create` throws `status = 409` on a duplicate email.
- Records are returned without `userId`; users include `passwordHash` (routes never send it to clients).
- Assessments keep their order (`position` column).

## Drivers
- `jsonRepository.js` is the interim file store (`server/data/db.json`).
- `mysqlRepository.js` uses `mysql2/promise` with a connection pool and parameterized queries. It runs every connection in UTC, returns timestamps as epoch milliseconds, and relies on the foreign keys in `server/db/schema.sql` for cascades. Set `DB_DRIVER=mysql` and the `DB_*` variables, then run `pnpm db:schema`.

## To add another database
Implement the same methods in a new file and register it in `repositories/index.js`.
