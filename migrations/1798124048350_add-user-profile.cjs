/**
 * Perfil editable: bio, WhatsApp con consentimiento, zona de trabajo y oficios/especialidades
 * enlazados al catalogo (categories / category_skills), con sinonimos para la busqueda.
 *
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
exports.shorthands = undefined;

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
exports.up = (pgm) => {
  pgm.addColumns('users', {
    bio: { type: 'varchar(500)' },
    phone: { type: 'varchar(20)' },
    phone_consent_at: { type: 'timestamptz' },
    department_code: { type: 'varchar(2)' },
    municipality_code: { type: 'varchar(5)' },
  });

  pgm.addConstraint('users', 'users_municipality_requires_department', {
    check: 'municipality_code IS NULL OR department_code IS NOT NULL',
  });
  pgm.addConstraint('users', 'users_phone_requires_consent', {
    check: 'phone IS NULL OR phone_consent_at IS NOT NULL',
  });

  // Especialidades sugeridas por usuarios quedan 'pending' hasta que un admin las apruebe.
  pgm.addColumns('category_skills', {
    status: { type: 'varchar(20)', notNull: true, default: 'approved' },
    suggested_by: { type: 'integer', references: 'users', onDelete: 'SET NULL' },
    created_at: { type: 'timestamptz', default: pgm.func('current_timestamp') },
  });
  pgm.addConstraint('category_skills', 'category_skills_status_check', {
    check: "status IN ('approved', 'pending')",
  });

  pgm.createTable('user_categories', {
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'CASCADE' },
    category_id: { type: 'integer', notNull: true, references: 'categories', onDelete: 'CASCADE' },
    // Orden de seleccion (created_at empata dentro de una misma transaccion).
    position: { type: 'smallint', notNull: true, default: 0 },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('user_categories', 'user_categories_pkey', { primaryKey: ['user_id', 'category_id'] });

  pgm.createTable('user_skills', {
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'CASCADE' },
    category_skill_id: { type: 'integer', notNull: true, references: 'category_skills', onDelete: 'CASCADE' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('user_skills', 'user_skills_pkey', { primaryKey: ['user_id', 'category_skill_id'] });
  pgm.createIndex('user_skills', 'category_skill_id');
  pgm.createIndex('user_categories', 'category_id');

  pgm.createTable('taxonomy_aliases', {
    id: 'id',
    alias: { type: 'varchar(60)', notNull: true },
    alias_key: { type: 'varchar(60)', notNull: true, unique: true },
    category_id: { type: 'integer', references: 'categories', onDelete: 'CASCADE' },
    category_skill_id: { type: 'integer', references: 'category_skills', onDelete: 'CASCADE' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('taxonomy_aliases', 'taxonomy_aliases_exactly_one_target', {
    check: '(category_id IS NULL) <> (category_skill_id IS NULL)',
  });
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
exports.down = (pgm) => {
  pgm.dropTable('taxonomy_aliases');
  pgm.dropTable('user_skills');
  pgm.dropTable('user_categories');

  pgm.dropConstraint('category_skills', 'category_skills_status_check');
  pgm.dropColumns('category_skills', ['status', 'suggested_by', 'created_at']);

  pgm.dropConstraint('users', 'users_phone_requires_consent');
  pgm.dropConstraint('users', 'users_municipality_requires_department');
  pgm.dropColumns('users', ['bio', 'phone', 'phone_consent_at', 'department_code', 'municipality_code']);
};
