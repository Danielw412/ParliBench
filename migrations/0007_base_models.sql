-- Existing product configurations and their ballots remain a separate historical cohort.
ALTER TABLE systems ADD COLUMN baseline INTEGER NOT NULL DEFAULT 0 CHECK(baseline IN (0,1));
CREATE UNIQUE INDEX one_base_model ON systems(lower(model)) WHERE baseline=1;
CREATE VIEW current_systems AS SELECT * FROM systems WHERE baseline=(SELECT max(baseline) FROM systems);
CREATE TRIGGER preserve_model_identity BEFORE UPDATE ON systems
WHEN NEW.baseline<>OLD.baseline OR (OLD.baseline=1 AND (
  NEW.model<>OLD.model OR NEW.interface<>OLD.interface OR NEW.provider<>OLD.provider
  OR NEW.reasoning IS NOT OLD.reasoning OR NEW.configuration<>OLD.configuration))
BEGIN SELECT RAISE(ABORT,'Register a new model instead of changing benchmark identity'); END;

-- Upgrade populated catalogs together. Empty installations still choose their own models.
INSERT INTO systems(id,display_name,provider,model,interface,reasoning,configuration,baseline)
SELECT 'base-gpt-6_3-astra','GPT-6.3 Astra','OpenAI','gpt-6.3-astra','Codex','high','Fresh context, no tools',1
WHERE EXISTS (SELECT 1 FROM systems WHERE baseline=0)
UNION ALL
SELECT 'base-claude-opus-5-5','Claude Opus 5.5','Anthropic','claude-opus-5-5','Claude Code','high','Fresh context, no tools',1
WHERE EXISTS (SELECT 1 FROM systems WHERE baseline=0);
INSERT INTO admin_audit(actor_username,action,entity,entity_id,summary)
SELECT 'migration-0007','create','system',id,'Registered base model ' || display_name
FROM systems WHERE baseline=1;
