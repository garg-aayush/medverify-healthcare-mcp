import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { randomUUID } from "crypto";

import { CacheService } from "./cache-service.js";
import { FDATool } from "./fda-tool.js";
import { PubMedTool } from "./pubmed-tool.js";
import { HealthTopicsTool } from "./health-topics-tool.js";
import { ClinicalTrialsTool } from "./clinical-trials-tool.js";
import { MedicalTerminologyTool } from "./medical-terminology-tool.js";
import { MedRxivTool } from "./medrxiv-tool.js";
import { MedicalCalculatorTool } from "./medical-calculator-tool.js";
import { NcbiBookshelfTool } from "./ncbi-bookshelf-tool.js";
import { DicomTool } from "./dicom-tool.js";
import { UsageService } from "./usage-service.js";

const TOOL_DEFINITIONS = [
  {
    name: "fda_drug_lookup",
    description: "Look up drug information from the FDA database",
    inputSchema: {
      type: "object",
      properties: {
        drug_name: { type: "string", description: "Name of the drug to search for" },
        search_type: {
          type: "string",
          description: "Type of information to retrieve: 'label', 'adverse_events', or 'general'",
          enum: ["general", "label", "adverse_events"],
          default: "general",
        },
      },
      required: ["drug_name"],
    },
  },
  {
    name: "pubmed_search",
    description: "Search for medical literature in PubMed database",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query for medical literature" },
        max_results: { type: "number", default: 5, minimum: 1, maximum: 100 },
        date_range: { type: "string", default: "" },
        open_access: { type: "boolean", default: false },
      },
      required: ["query"],
    },
  },
  {
    name: "medrxiv_search",
    description: "Search for pre-print articles on medRxiv",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query for medRxiv articles" },
        max_results: { type: "number", default: 10, minimum: 1, maximum: 100 },
      },
      required: ["query"],
    },
  },
  {
    name: "calculate_bmi",
    description: "Calculate Body Mass Index (BMI)",
    inputSchema: {
      type: "object",
      properties: {
        height_meters: { type: "number", description: "Height in meters" },
        weight_kg: { type: "number", description: "Weight in kilograms" },
      },
      required: ["height_meters", "weight_kg"],
    },
  },
  {
    name: "ncbi_bookshelf_search",
    description: "Search the NCBI Bookshelf for biomedical books and documents",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query for NCBI Bookshelf" },
        max_results: { type: "number", default: 10, minimum: 1, maximum: 100 },
      },
      required: ["query"],
    },
  },
  {
    name: "extract_dicom_metadata",
    description: "Extract metadata from a DICOM file",
    inputSchema: {
      type: "object",
      properties: {
        file_path: { type: "string", description: "Path to the DICOM file" },
      },
      required: ["file_path"],
    },
  },
  {
    name: "health_topics",
    description: "Get evidence-based health information on various topics",
    inputSchema: {
      type: "object",
      properties: {
        topic: { type: "string", description: "Health topic to search for information" },
        language: { type: "string", enum: ["en", "es"], default: "en" },
      },
      required: ["topic"],
    },
  },
  {
    name: "clinical_trials_search",
    description: "Search for clinical trials by condition, status, and other parameters",
    inputSchema: {
      type: "object",
      properties: {
        condition: { type: "string", description: "Medical condition or disease to search for" },
        status: {
          type: "string",
          enum: ["recruiting", "completed", "active", "not_recruiting", "all"],
          default: "recruiting",
        },
        max_results: { type: "number", default: 10, minimum: 1, maximum: 100 },
      },
      required: ["condition"],
    },
  },
  {
    name: "lookup_icd_code",
    description: "Look up ICD-10 codes by code or description",
    inputSchema: {
      type: "object",
      properties: {
        code: { type: "string", description: "ICD-10 code to look up" },
        description: { type: "string", description: "Medical condition description to search for" },
        max_results: { type: "number", default: 10, minimum: 1, maximum: 50 },
      },
    },
  },
  {
    name: "get_usage_stats",
    description: "Get usage statistics for the current session",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "get_all_usage_stats",
    description: "Get overall usage statistics for all sessions",
    inputSchema: { type: "object", properties: {} },
  },
];

export function createMcpServer() {
  const cacheService = new CacheService(parseInt(process.env.CACHE_TTL) || 86400);
  const usageService = new UsageService();

  const fdaTool = new FDATool(cacheService);
  const pubmedTool = new PubMedTool(cacheService);
  const healthTopicsTool = new HealthTopicsTool(cacheService);
  const clinicalTrialsTool = new ClinicalTrialsTool(cacheService);
  const medicalTerminologyTool = new MedicalTerminologyTool(cacheService);
  const medrxivTool = new MedRxivTool(cacheService);
  const medicalCalculatorTool = new MedicalCalculatorTool(cacheService);
  const ncbiBookshelfTool = new NcbiBookshelfTool(cacheService);
  const dicomTool = new DicomTool(cacheService);

  const sessionId = randomUUID();

  const server = new Server(
    { name: "healthcare-mcp", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOL_DEFINITIONS,
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    try {
      usageService.recordUsage(sessionId, name);
      let result;
      switch (name) {
        case "fda_drug_lookup":
          result = await fdaTool.lookupDrug(args.drug_name, args.search_type);
          break;
        case "pubmed_search":
          result = await pubmedTool.searchLiterature(
            args.query, args.max_results, args.date_range, args.open_access,
          );
          break;
        case "medrxiv_search":
          result = await medrxivTool.search(args.query, args.max_results);
          break;
        case "calculate_bmi":
          result = medicalCalculatorTool.calculateBmi(args.height_meters, args.weight_kg);
          break;
        case "ncbi_bookshelf_search":
          result = await ncbiBookshelfTool.search(args.query, args.max_results);
          break;
        case "extract_dicom_metadata":
          result = dicomTool.extractMetadata(args.file_path);
          break;
        case "health_topics":
          result = await healthTopicsTool.getHealthTopics(args.topic, args.language);
          break;
        case "clinical_trials_search":
          result = await clinicalTrialsTool.searchTrials(
            args.condition, args.status, args.max_results,
          );
          break;
        case "lookup_icd_code":
          result = await medicalTerminologyTool.lookupICDCode(
            args.code, args.description, args.max_results,
          );
          break;
        case "get_usage_stats":
          result = usageService.getSessionUsage(sessionId);
          break;
        case "get_all_usage_stats":
          result = usageService.getAllUsageStats();
          break;
        default:
          throw new Error(`Unknown tool: ${name}`);
      }
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    } catch (error) {
      console.error(`Error executing tool ${name}:`, error);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              { status: "error", error_message: error.message },
              null,
              2,
            ),
          },
        ],
        isError: true,
      };
    }
  });

  return { server, sessionId, cacheService };
}
