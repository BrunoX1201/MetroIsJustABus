import type pg from 'pg';

interface Stop {
  id: string;
  code: string;
  name: string;
}

interface Line extends Stop {
  lineType: 'urban' | 'suburban';
}

interface LinePattern {
  direction: 'P-S' | 'S-P';
  patternNo: number;
  stopIds: string[];
}

export function createCatalogueRepository(pool: pg.Pool) {
  return {
    async listLines() {
      const { rows } = await pool.query<Line>(`
        SELECT id, source_code AS code, name, line_type AS "lineType"
        FROM lines
        ORDER BY source_code ASC
      `);
      return rows;
    },
    async findLine(id: string) {
      const { rows } = await pool.query<Line & { patterns: LinePattern[] }>(`
        SELECT l.id, l.source_code AS code, l.name, l.line_type AS "lineType",
               COALESCE((
                 SELECT json_agg(json_build_object(
                   'direction', pattern.direction,
                   'patternNo', pattern.pattern_no,
                   'stopIds', pattern.stop_ids
                 ) ORDER BY pattern.direction ASC, pattern.pattern_no ASC)
                 FROM (
                   SELECT direction, pattern_no, array_agg(stop_id ORDER BY position) AS stop_ids
                   FROM line_stops
                   WHERE line_id = l.id
                   GROUP BY direction, pattern_no
                 ) AS pattern
               ), '[]'::json) AS patterns
        FROM lines l
        WHERE l.id = $1
      `, [id]);
      return rows[0];
    },
    async listStops() {
      const { rows } = await pool.query<Stop>(`
        SELECT id, source_code AS code, name
        FROM stops
        ORDER BY source_code ASC
      `);
      return rows;
    },
    async findStop(id: string) {
      const { rows } = await pool.query<Stop>('SELECT id, source_code AS code, name FROM stops WHERE id = $1', [id]);
      return rows[0];
    },
  };
}
