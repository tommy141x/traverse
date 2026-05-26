ALTER TABLE requests ADD COLUMN gitea_issue_id INTEGER;
ALTER TABLE requests ADD COLUMN gitea_issue_number INTEGER;
ALTER TABLE requests ADD COLUMN gitea_issue_url TEXT;
CREATE INDEX idx_requests_gitea_issue_number ON requests(gitea_issue_number) WHERE gitea_issue_number IS NOT NULL;
