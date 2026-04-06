/**
 * Manages runtime model configuration via shared config/models.json file
 * Reads fresh on every call (no caching) so model swaps take effect instantly
 */
import fs from 'fs';
import path from 'path';
export class ModelConfigStore {
    constructor(configPath) {
        this.configPath = configPath || process.env.MODEL_CONFIG_PATH || './config/models.json';
    }
    /**
     * Get the model for an MCP service (reads file fresh)
     */
    getModel(mcpName, fallback) {
        try {
            const config = this.readConfig();
            return config[mcpName]?.model || fallback;
        }
        catch {
            return fallback;
        }
    }
    /**
     * Set the model for an MCP service
     */
    setModel(mcpName, model) {
        const config = this.readConfig();
        if (!config[mcpName]) {
            config[mcpName] = {
                model,
                lastUpdated: new Date().toISOString(),
                callCount: 0,
                totalInputChars: 0,
                totalOutputChars: 0
            };
        }
        else {
            config[mcpName].model = model;
            config[mcpName].lastUpdated = new Date().toISOString();
        }
        this.writeConfig(config);
    }
    /**
     * Record a tool call for statistics
     */
    recordCall(mcpName, inputChars, outputChars) {
        const config = this.readConfig();
        if (!config[mcpName]) {
            config[mcpName] = {
                model: 'unknown',
                lastUpdated: new Date().toISOString(),
                callCount: 0,
                totalInputChars: 0,
                totalOutputChars: 0
            };
        }
        config[mcpName].callCount++;
        config[mcpName].totalInputChars += inputChars;
        config[mcpName].totalOutputChars += outputChars;
        config[mcpName].lastUpdated = new Date().toISOString();
        this.writeConfig(config);
    }
    /**
     * Get all configuration
     */
    getAll() {
        return this.readConfig();
    }
    /**
     * Reset statistics for one or all MCPs
     */
    resetStats(mcpName) {
        const config = this.readConfig();
        if (mcpName) {
            if (config[mcpName]) {
                config[mcpName].callCount = 0;
                config[mcpName].totalInputChars = 0;
                config[mcpName].totalOutputChars = 0;
                config[mcpName].lastUpdated = new Date().toISOString();
            }
        }
        else {
            // Reset all
            for (const key of Object.keys(config)) {
                config[key].callCount = 0;
                config[key].totalInputChars = 0;
                config[key].totalOutputChars = 0;
                config[key].lastUpdated = new Date().toISOString();
            }
        }
        this.writeConfig(config);
    }
    readConfig() {
        try {
            const content = fs.readFileSync(this.configPath, 'utf-8');
            return JSON.parse(content);
        }
        catch {
            return {};
        }
    }
    writeConfig(config) {
        const dir = path.dirname(this.configPath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        // Atomic write
        const tmpPath = `${this.configPath}.tmp`;
        fs.writeFileSync(tmpPath, JSON.stringify(config, null, 2));
        fs.renameSync(tmpPath, this.configPath);
    }
}
