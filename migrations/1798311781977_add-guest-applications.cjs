/**
 * Postulacion sin cuenta: la postulacion queda pendiente en el servidor hasta que la persona
 * confirma su correo. token_hash guarda el SHA-256 del token de un solo uso (nunca el crudo).
 *
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
exports.shorthands = undefined;

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
exports.up = (pgm) => {
  pgm.createTable('guest_applications', {
    id: 'id',
    token_hash: { type: 'varchar(64)', notNull: true, unique: true },
    email: { type: 'varchar(255)', notNull: true },
    name: { type: 'varchar(255)', notNull: true },
    project_id: { type: 'integer', notNull: true, references: 'projects', onDelete: 'CASCADE' },
    proposal: { type: 'text', notNull: true },
    bid: { type: 'numeric(14,2)' },
    expires_at: { type: 'timestamptz', notNull: true },
    used_at: { type: 'timestamptz' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('guest_applications', 'email');
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
exports.down = (pgm) => {
  pgm.dropTable('guest_applications');
};
