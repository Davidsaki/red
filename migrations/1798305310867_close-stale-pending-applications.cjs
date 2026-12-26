/**
 * Backfill: cierra las aplicaciones 'pending' de proyectos que ya terminaron
 * (cancelled / closed / completed). Desde ahora la app lo hace sola al cambiar el
 * estado del proyecto; esto limpia lo que quedo atras. No envia correos.
 *
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
exports.shorthands = undefined;

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
exports.up = (pgm) => {
  pgm.sql(`
    UPDATE applications SET status = 'rejected'
    WHERE status = 'pending'
      AND project_id IN (SELECT id FROM projects WHERE status IN ('cancelled', 'closed', 'completed'))
  `);
};

/**
 * No-op deliberado: despues del backfill no se pueden distinguir las filas que
 * este migration cerro de las que se rechazaron normalmente.
 */
exports.down = () => {};
