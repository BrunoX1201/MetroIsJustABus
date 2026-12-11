-- R-21: foreign keys of the disruption targets to the network model (disruptions design.md §3),
-- deferred by 1797000000000_disruptions.sql until the network tables existed (1797000000002_network.sql).
-- The trip target is anchored on revision 1 of the recurring schedule (PR #20, network-model.md).
-- NO ACTION, like the network FKs: a referenced line, stop or revision 1 cannot be deleted (DV-12).
-- Compatible with the previous image (ADR-0010): it ran with networkNotAvailable and rejected every target.

-- Up Migration

ALTER TABLE disruption_lines
  ADD CONSTRAINT disruption_lines_line_fkey FOREIGN KEY (line_id) REFERENCES lines (id);
ALTER TABLE disruption_stops
  ADD CONSTRAINT disruption_stops_stop_fkey FOREIGN KEY (stop_id) REFERENCES stops (id);
ALTER TABLE disruption_not_served_stops
  ADD CONSTRAINT disruption_not_served_stops_stop_fkey FOREIGN KEY (stop_id) REFERENCES stops (id);
ALTER TABLE disruption_trips
  ADD CONSTRAINT disruption_trips_schedule_fkey FOREIGN KEY (schedule_id, schedule_version)
    REFERENCES schedule_versions (schedule_id, version);

-- Down Migration

ALTER TABLE disruption_trips DROP CONSTRAINT disruption_trips_schedule_fkey;
ALTER TABLE disruption_not_served_stops DROP CONSTRAINT disruption_not_served_stops_stop_fkey;
ALTER TABLE disruption_stops DROP CONSTRAINT disruption_stops_stop_fkey;
ALTER TABLE disruption_lines DROP CONSTRAINT disruption_lines_line_fkey;
