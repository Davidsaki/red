/**
 * Eliminacion de cuenta self-service: soft delete (anonimizacion) con confirmacion por correo.
 * - users.deleted_at marca la cuenta anonimizada.
 * - account_deletion_tokens guarda el SHA-256 del token de un solo uso (nunca el token crudo).
 *
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
exports.shorthands = undefined;

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
exports.up = (pgm) => {
  pgm.addColumns('users', {
    deleted_at: { type: 'timestamptz' },
  });

  pgm.createTable('account_deletion_tokens', {
    id: 'id',
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'CASCADE' },
    token_hash: { type: 'varchar(64)', notNull: true, unique: true },
    expires_at: { type: 'timestamptz', notNull: true },
    used_at: { type: 'timestamptz' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('account_deletion_tokens', 'user_id');
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
exports.down = (pgm) => {
  pgm.dropTable('account_deletion_tokens');
  pgm.dropColumns('users', ['deleted_at']);
};
