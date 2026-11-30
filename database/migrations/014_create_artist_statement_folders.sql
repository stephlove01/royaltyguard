USE royaltyguard;

CREATE TABLE artist_statement_folders (
    folder_id VARCHAR(255) PRIMARY KEY,
    artist_id INT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_artist_statement_folders_artist
        FOREIGN KEY (artist_id)
        REFERENCES artists(id)
        ON DELETE CASCADE,

    INDEX idx_artist_statement_folders_artist_id (artist_id)
);
