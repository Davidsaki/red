/**
 * Ampliar columnas de dinero: decimal(10,2) topaba en 99.999.999,99 pero la
 * validacion permite hasta 50.000.000.000 (un proyecto de 150M COP fallaba con 500).
 *
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
exports.shorthands = undefined;

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
exports.up = (pgm) => {
  pgm.alterColumn('projects', 'budget', { type: 'decimal(14,2)' });
  pgm.alterColumn('applications', 'bid', { type: 'decimal(14,2)' });
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
exports.down = (pgm) => {
  pgm.alterColumn('projects', 'budget', { type: 'decimal(10,2)' });
  pgm.alterColumn('applications', 'bid', { type: 'decimal(10,2)' });
};
