-- Add indexes for commonly filtered/sorted columns on requests
CREATE INDEX IF NOT EXISTS `requests_status_idx` ON `requests` (`status`);
CREATE INDEX IF NOT EXISTS `requests_type_idx` ON `requests` (`type`);
CREATE INDEX IF NOT EXISTS `requests_product_idx` ON `requests` (`product`);
CREATE INDEX IF NOT EXISTS `requests_submitted_at_idx` ON `requests` (`submitted_at`);
CREATE INDEX IF NOT EXISTS `requests_kanban_status_idx` ON `requests` (`kanban_status`);
CREATE INDEX IF NOT EXISTS `requests_user_id_idx` ON `requests` (`user_id`);

-- Add index on votes.user_id for user-specific vote lookups
CREATE INDEX IF NOT EXISTS `votes_user_id_idx` ON `votes` (`user_id`);
