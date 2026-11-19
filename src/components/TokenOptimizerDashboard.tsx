"use client";

import { useState } from "react";
import AdminUserManagement, { UserData } from "./admin/AdminUserManagement";
import AdminSessionLogs, { LogSessionItem } from "./admin/AdminSessionLogs";
import AdminAnalyticsCharts from "./admin/AdminAnalyticsCharts";

export interface Model {
  id: string;
  name: string;
  provider: string;
  price: number;
}

export interface OptimizationSession {
  id: string;
  raw_prompt: string;
  opt_prompt: string;
  language: string;
  time: string;
  tokensSaved: number;
  model: Model;
  userId?: string | null;
  adminId?: string | null;
  user?: {
    id: string;
    name: string;
    surname: string;
    email: string;
    role?: string;
  } | null;
  admin?: {
    id: string;
    name: string;
    surname: string;
    email: string;
  } | null;
}

interface TokenOptimizerProps {
  models: Model[];
  initialSessions: OptimizationSession[];
  initialUsers?: UserData[];
  currentUser: {
    id: string;
    name: string;
    surname: string;
    email: string;
    role: string;
    isAdmin: boolean;
    totalPrompts: number;
    tokenQuota?: number;
    tokensUsed?: number;
  };
}

export interface OptimizationResultView {
  engine: "fast" | "ai" | "hybrid";
  raw_prompt: string;
  opt_prompt: string;
  rawTokensEstimate: number;
  optTokensEstimate: number;
  tokensSaved: number;
  savingsPercentage: number;
  moneySaved: number;
  timeTakenMs?: number;
}

function estimateTokensClient(text: string): number {
  if (!text) return 0;
  const words = text.trim().split(/\s+/).filter(Boolean);
  const charBased = Math.ceil(text.length / 3.8);
  return Math.max(words.length, charBased);
}

export default function TokenOptimizerDashboard({
  models,
  initialSessions,
  initialUsers = [],
  currentUser,
}: TokenOptimizerProps) {
  const [sessions, setSessions] = useState<OptimizationSession[]>(initialSessions);
  const [users, setUsers] = useState<UserData[]>(initialUsers);
  const [selectedModelId, setSelectedModelId] = useState(models[0]?.id || "");
  const [language, setLanguage] = useState("English");
  const [activeTab, setActiveTab] = useState<
    "admin-analytics" | "admin-users" | "admin-logs" | "optimizer" | "portfolio"
  >(currentUser.isAdmin ? "admin-analytics" : "optimizer");

  // Single unified prompt input
  const [prompt, setPrompt] = useState("");
  // Selected optimization engine mode
  const [optimizationMode, setOptimizationMode] = useState<"fast" | "ai" | "hybrid">("fast");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [copiedInput, setCopiedInput] = useState(false);
  const [selectedUserIdForLogs, setSelectedUserIdForLogs] = useState<string | null>(null);

  // User quotas
  const [userTokensUsed, setUserTokensUsed] = useState(currentUser.tokensUsed || 0);
  const userTokenQuota = currentUser.tokenQuota || 10000;

  // Unified Result
  const [result, setResult] = useState<OptimizationResultView | null>(null);

  // Moteur d'optimisation options (for fast & hybrid)
  const [options, setOptions] = useState({
    replaceUuids: true,
    shortenUrls: true,
    reduceTimestamps: true,
    normalizeWhitespace: true,
    cleanUnicode: true,
    stripBase64: true,
    removeRedundancy: true,
  });

  const selectedModel = models.find((m) => m.id === selectedModelId) || models[0];
  const modelPricePer1k = selectedModel?.price || 50;

  // Real-time input metrics
  const liveRawTokens = estimateTokensClient(prompt);
  const liveCharCount = prompt.length;
  const liveWordCount = prompt.trim() ? prompt.trim().split(/\s+/).length : 0;

  // Presets
  const presets = {
    verbose:
      "Hello dear AI assistant! Could you please be so kind as to help me analyze customer order 550e8400-e29b-41d4-a716-446655440000 placed at 2024-03-15T14:32:45.981423Z by customer 7c9e6679-7425-40de-944b-e07fc1f90ae7? The invoice report is located at https://s3.amazonaws.com/invoices/report_2024.json?X-Amz-Signature=abc123longsignature9876543210. Please give me a detailed, in-depth, step-by-step review.",
    python:
      "def calculate_total_price(item_price, tax_rate, discount_amount):\n    # Calculate final price\n    price_after_discount = item_price - discount_amount\n    price_after_tax = price_after_discount * (1 + tax_rate)\n    return price_after_tax",
    api:
      "{\n  \"customer_order_id\": \"9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d\",\n  \"created_at\": \"2024-03-15T14:32:45.123Z\",\n  \"download_link\": \"https://api.example.com/export.csv?token=secret1234567890abcdef\",\n  \"status\": \"PENDING\"\n}",
  };

  // Main optimization handler
  async function handleExecuteOptimization(modeOverride?: "fast" | "ai" | "hybrid") {
    const targetMode = modeOverride || optimizationMode;
    if (!prompt.trim()) return;

    setLoading(true);
    setError("");
    const startTime = performance.now();

    try {
      if (targetMode === "fast") {
        // Fast Heuristic Optimizer via /api/optimize
        const res = await fetch("/api/optimize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            raw_prompt: prompt,
            modelId: selectedModelId,
            language,
            ...options,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Erreur lors de l'optimisation");
        }

        const endTime = performance.now();
        const duration = Math.round(endTime - startTime);

        const money = ((data.metrics.tokensSaved || 0) / 1000) * (selectedModel?.price || 0);

        setResult({
          engine: "fast",
          raw_prompt: data.metrics.raw_prompt,
          opt_prompt: data.metrics.opt_prompt,
          rawTokensEstimate: data.metrics.rawTokensEstimate,
          optTokensEstimate: data.metrics.optTokensEstimate,
          tokensSaved: data.metrics.tokensSaved,
          savingsPercentage: data.metrics.savingsPercentage,
          moneySaved: money,
          timeTakenMs: duration,
        });

        if (data.session) {
          setSessions([data.session, ...sessions]);
        }

        if (!currentUser.isAdmin && data.metrics?.optTokensEstimate) {
          setUserTokensUsed((prev) => prev + data.metrics.optTokensEstimate);
        }
      } else if (targetMode === "ai") {
        // AI Optimizer via Python microservice
        const res = await fetch("http://127.0.0.1:8000/optimize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt }),
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.detail || `Serveur AI indisponible (${res.status})`);
        }

        const data = await res.json();
        const endTime = performance.now();
        const duration = Math.round(endTime - startTime);

        const rawTok = estimateTokensClient(prompt);
        const optTok = estimateTokensClient(data.optimizedPrompt);
        const saved = Math.max(0, rawTok - optTok);
        const pct = rawTok > 0 ? Math.round((saved / rawTok) * 100) : 0;
        const money = (saved / 1000) * (selectedModel?.price || 0);

        setResult({
          engine: "ai",
          raw_prompt: prompt,
          opt_prompt: data.optimizedPrompt,
          rawTokensEstimate: rawTok,
          optTokensEstimate: optTok,
          tokensSaved: saved,
          savingsPercentage: pct,
          moneySaved: money,
          timeTakenMs: duration,
        });
      } else if (targetMode === "hybrid") {
        // Hybrid Pipeline: Fast Heuristics first, then Ollama AI
        // Step 1: Fast Heuristics
        const fastRes = await fetch("/api/optimize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            raw_prompt: prompt,
            modelId: selectedModelId,
            language,
            ...options,
          }),
        });

        const fastData = await fastRes.json();
        if (!fastRes.ok) {
          throw new Error(fastData.error || "Étape 1 (Heuristique) échouée");
        }

        const intermediatePrompt = fastData.metrics.opt_prompt;

        // Step 2: AI Refinement
        const aiRes = await fetch("http://127.0.0.1:8000/optimize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: intermediatePrompt }),
        });

        let finalPrompt = intermediatePrompt;
        if (aiRes.ok) {
          const aiData = await aiRes.json();
          finalPrompt = aiData.optimizedPrompt;
        }

        const endTime = performance.now();
        const duration = Math.round(endTime - startTime);

        const rawTok = estimateTokensClient(prompt);
        const optTok = estimateTokensClient(finalPrompt);
        const saved = Math.max(0, rawTok - optTok);
        const pct = rawTok > 0 ? Math.round((saved / rawTok) * 100) : 0;
        const money = (saved / 1000) * (selectedModel?.price || 0);

        setResult({
          engine: "hybrid",
          raw_prompt: prompt,
          opt_prompt: finalPrompt,
          rawTokensEstimate: rawTok,
          optTokensEstimate: optTok,
          tokensSaved: saved,
          savingsPercentage: pct,
          moneySaved: money,
          timeTakenMs: duration,
        });

        if (fastData.session) {
          setSessions([fastData.session, ...sessions]);
        }
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Erreur lors de la communication avec le serveur d'optimisation."
      );
    } finally {
      setLoading(false);
    }
  }

  function handleCopy(text: string) {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleReplaceInputWithOutput() {
    if (result?.opt_prompt) {
      setPrompt(result.opt_prompt);
      setCopiedInput(true);
      setTimeout(() => setCopiedInput(false), 2000);
    }
  }

  function handleViewUserLogs(userId: string) {
    setSelectedUserIdForLogs(userId);
    setActiveTab("admin-logs");
  }

  const totalTokensSaved = sessions.reduce((acc, s) => acc + (s.tokensSaved || 0), 0);
  const totalMoneySaved = sessions.reduce(
    (acc, s) => acc + ((s.tokensSaved || 0) / 1000) * (s.model?.price || 0),
    0
  );
  const avgSavings = sessions.length > 0 ? Math.round(totalTokensSaved / sessions.length) : 0;

  // Quota percentage for regular user
  const userQuotaPct = Math.min(
    100,
    Math.round((userTokensUsed / Math.max(1, userTokenQuota)) * 100)
  );
  const isNearQuota = userQuotaPct >= 80;
  const isOverQuota = userQuotaPct >= 100;

  return (
    <div className="space-y-8">
      {/* Global Quick KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 shadow-lg backdrop-blur-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            {currentUser.isAdmin ? "Total Sessions Traitées" : "Sessions Réalisées"}
          </p>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white">{sessions.length}</span>
            <span className="text-xs text-slate-500">requêtes</span>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-5 shadow-lg backdrop-blur-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            Tokens Économisés
          </p>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-emerald-300">
              +{totalTokensSaved.toLocaleString()}
            </span>
            <span className="text-xs text-emerald-400/80">tokens</span>
          </div>
        </div>

        <div className="rounded-2xl border border-cyan-500/30 bg-cyan-950/20 p-5 shadow-lg backdrop-blur-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
            Gain Moyen / Requête
          </p>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-cyan-300">~{avgSavings}</span>
            <span className="text-xs text-cyan-400/80">tokens / prompt</span>
          </div>
        </div>

        <div className="rounded-2xl border border-indigo-500/30 bg-indigo-950/20 p-5 shadow-lg">
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
            Argent Économisé
          </p>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-indigo-300">
              ${totalMoneySaved.toFixed(2)}
            </span>
            <span className="text-xs text-indigo-400/80">USD</span>
          </div>
        </div>
      </div>

      {/* Tabs navigation */}
      <div className="flex flex-wrap border-b border-slate-800 gap-2 sm:gap-6 text-sm font-medium">
        {currentUser.isAdmin && (
          <>
            <button
              onClick={() => setActiveTab("admin-analytics")}
              className={`pb-3 transition flex items-center gap-2 ${
                activeTab === "admin-analytics"
                  ? "border-b-2 border-indigo-500 text-indigo-400 font-bold"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <span>📈</span> Graphiques & Vue Globale
            </button>

            <button
              onClick={() => setActiveTab("admin-users")}
              className={`pb-3 transition flex items-center gap-2 ${
                activeTab === "admin-users"
                  ? "border-b-2 border-indigo-500 text-indigo-400 font-bold"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <span>👥</span> Gestion Utilisateurs & Quotas ({users.length})
            </button>

            <button
              onClick={() => setActiveTab("admin-logs")}
              className={`pb-3 transition flex items-center gap-2 ${
                activeTab === "admin-logs"
                  ? "border-b-2 border-indigo-500 text-indigo-400 font-bold"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <span>📜</span> Logs Détaillés ({sessions.length})
            </button>
          </>
        )}

        <button
          onClick={() => setActiveTab("optimizer")}
          className={`pb-3 transition flex items-center gap-2 ${
            activeTab === "optimizer"
              ? "border-b-2 border-indigo-500 text-indigo-400 font-bold"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <span>⚡</span> Studio d'Optimisation Unifié
        </button>

        <button
          onClick={() => setActiveTab("portfolio")}
          className={`pb-3 transition flex items-center gap-2 ${
            activeTab === "portfolio"
              ? "border-b-2 border-indigo-500 text-indigo-400 font-bold"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <span>📊</span> Historique Récent
        </button>
      </div>

      {/* TAB 1: ADMIN ANALYTICS & CHARTS */}
      {currentUser.isAdmin && activeTab === "admin-analytics" && (
        <AdminAnalyticsCharts users={users} sessions={sessions as LogSessionItem[]} />
      )}

      {/* TAB 2: ADMIN USER MANAGEMENT */}
      {currentUser.isAdmin && activeTab === "admin-users" && (
        <AdminUserManagement
          users={users}
          onUserCreated={(newUser) => setUsers([newUser, ...users])}
          onUserUpdated={(updatedUser) =>
            setUsers(users.map((u) => (u.id === updatedUser.id ? updatedUser : u)))
          }
          onUserDeleted={(deletedId) => setUsers(users.filter((u) => u.id !== deletedId))}
          onViewUserLogs={handleViewUserLogs}
        />
      )}

      {/* TAB 3: ADMIN DETAILED LOGS */}
      {currentUser.isAdmin && activeTab === "admin-logs" && (
        <AdminSessionLogs
          sessions={sessions as LogSessionItem[]}
          selectedUserId={selectedUserIdForLogs}
          onClearUserFilter={() => setSelectedUserIdForLogs(null)}
          onSessionDeleted={(delId) => setSessions(sessions.filter((s) => s.id !== delId))}
        />
      )}

      {/* TAB 4: UNIFIED STUDIO (FAST + AI OPTIMIZER) */}
      {activeTab === "optimizer" && (
        <div className="space-y-6">
          {/* User Quota Banner for standard users */}
          {!currentUser.isAdmin && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-300">Votre Quota de Tokens :</span>
                <span className="font-mono text-slate-200">
                  {userTokensUsed.toLocaleString()} /{" "}
                  <strong className="text-indigo-300">{userTokenQuota.toLocaleString()}</strong>{" "}
                  tokens ({userQuotaPct}%)
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full transition-all duration-300 ${
                    isOverQuota
                      ? "bg-red-500"
                      : isNearQuota
                      ? "bg-amber-400"
                      : "bg-gradient-to-r from-emerald-500 to-indigo-500"
                  }`}
                  style={{ width: `${userQuotaPct}%` }}
                />
              </div>
              {isOverQuota && (
                <p className="mt-2 text-xs text-red-400">
                  ⚠️ Votre quota est épuisé. Veuillez contacter votre administrateur pour augmenter
                  votre limite.
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Main Unified Editor & Results (8 cols) */}
            <div className="lg:col-span-8 space-y-6">
              {/* Card Container */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 shadow-xl backdrop-blur-md space-y-5">
                {/* Header & Controls */}
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
                  <div>
                    <h2 className="text-lg font-bold text-white flex items-center gap-2">
                      <span>⚡</span> Studio d'Optimisation de Tokens
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Combinez filtres heuristiques ultra-rapides et intelligence artificielle locale
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                        Modèle IA Cible
                      </label>
                      <select
                        value={selectedModelId}
                        onChange={(e) => setSelectedModelId(e.target.value)}
                        className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-200 focus:border-indigo-500 focus:outline-none"
                      >
                        {models.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.provider}) - ${m.price}/1k
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                        Langue
                      </label>
                      <select
                        value={language}
                        onChange={(e) => setLanguage(e.target.value)}
                        className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-200 focus:border-indigo-500 focus:outline-none"
                      >
                        <option value="English">English</option>
                        <option value="Français">Français</option>
                        <option value="Español">Español</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* MODE SELECTOR (Segmented Pill Switcher) */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-1.5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setOptimizationMode("fast")}
                      className={`flex flex-col items-center justify-center rounded-lg px-3 py-2 text-xs font-semibold transition ${
                        optimizationMode === "fast"
                          ? "bg-gradient-to-r from-indigo-600 to-cyan-600 text-white shadow-md shadow-indigo-600/20"
                          : "text-slate-400 hover:text-slate-200 hover:bg-slate-900"
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span>⚡</span>
                        <span>Méthode Rapide</span>
                      </div>
                      <span className="text-[10px] font-normal opacity-80 mt-0.5">
                        Heuristiques & Filtres (&lt; 5ms)
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setOptimizationMode("ai")}
                      className={`flex flex-col items-center justify-center rounded-lg px-3 py-2 text-xs font-semibold transition ${
                        optimizationMode === "ai"
                          ? "bg-gradient-to-r from-violet-600 to-pink-600 text-white shadow-md shadow-violet-600/20"
                          : "text-slate-400 hover:text-slate-200 hover:bg-slate-900"
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span>🤖</span>
                        <span>Ollama LLM</span>
                      </div>
                      <span className="text-[10px] font-normal opacity-80 mt-0.5">
                        Réécriture Code & Variables (Qwen)
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setOptimizationMode("hybrid")}
                      className={`flex flex-col items-center justify-center rounded-lg px-3 py-2 text-xs font-semibold transition ${
                        optimizationMode === "hybrid"
                          ? "bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-600/20"
                          : "text-slate-400 hover:text-slate-200 hover:bg-slate-900"
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span>🚀</span>
                        <span>Pipeline Hybride</span>
                      </div>
                      <span className="text-[10px] font-normal opacity-80 mt-0.5">
                        Filtres Rapides + Raffinement IA
                      </span>
                    </button>
                  </div>
                </div>

                {error && (
                  <div className="rounded-xl border border-red-500/40 bg-red-950/40 p-3 text-xs text-red-300 flex items-center justify-between">
                    <span>{error}</span>
                    <button onClick={() => setError("")} className="text-red-400 hover:text-white">
                      ✕
                    </button>
                  </div>
                )}

                {/* THE UNIFIED PROMPT TEXTAREA */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                      <span>Prompt ou Code Brut à Optimiser :</span>
                    </label>

                    {/* Presets */}
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <span className="text-slate-500">Exemples :</span>
                      <button
                        type="button"
                        onClick={() => setPrompt(presets.verbose)}
                        className="rounded bg-slate-800 px-2 py-0.5 text-indigo-300 hover:bg-slate-700 transition"
                      >
                        📝 Prompt verbeux
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrompt(presets.python)}
                        className="rounded bg-slate-800 px-2 py-0.5 text-violet-300 hover:bg-slate-700 transition"
                      >
                        🐍 Code Python
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrompt(presets.api)}
                        className="rounded bg-slate-800 px-2 py-0.5 text-emerald-300 hover:bg-slate-700 transition"
                      >
                        🌐 JSON/API
                      </button>
                    </div>
                  </div>

                  <div className="relative">
                    <textarea
                      required
                      rows={8}
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      placeholder="Collez ou rédigez votre prompt, texte, ou code Python ici..."
                      className="w-full rounded-xl border border-slate-700/80 bg-slate-950 p-4 font-mono text-xs text-slate-200 placeholder-slate-600 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 transition shadow-inner leading-relaxed"
                    />

                    {/* Live Stats bar under textarea */}
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-1.5 text-[11px] text-slate-400 font-mono">
                      <div className="flex items-center gap-3">
                        <span>
                          <strong className="text-slate-200">{liveCharCount}</strong> caractères
                        </span>
                        <span>•</span>
                        <span>
                          <strong className="text-indigo-300">~{liveRawTokens}</strong> tokens
                          estimés
                        </span>
                        <span>•</span>
                        <span>
                          <strong className="text-slate-400">{liveWordCount}</strong> mots
                        </span>
                      </div>

                      {prompt && (
                        <button
                          type="button"
                          onClick={() => {
                            setPrompt("");
                            setResult(null);
                          }}
                          className="text-slate-500 hover:text-slate-300 transition"
                        >
                          Effacer tout
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* ACTION BUTTONS */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <div className="text-xs text-slate-400">
                    Mode actif :{" "}
                    <span className="font-semibold text-white capitalize">
                      {optimizationMode === "fast"
                        ? "⚡ Méthode Rapide"
                        : optimizationMode === "ai"
                        ? "🤖 Ollama IA (Local)"
                        : "🚀 Pipeline Hybride"}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Primary Button that matches current mode */}
                    <button
                      type="button"
                      disabled={loading || !prompt.trim()}
                      onClick={() => handleExecuteOptimization()}
                      className={`inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs font-bold text-white shadow-lg transition disabled:opacity-50 disabled:cursor-not-allowed ${
                        optimizationMode === "fast"
                          ? "bg-gradient-to-r from-indigo-600 to-cyan-500 shadow-indigo-600/30 hover:opacity-90"
                          : optimizationMode === "ai"
                          ? "bg-gradient-to-r from-violet-600 to-pink-500 shadow-violet-600/30 hover:opacity-90"
                          : "bg-gradient-to-r from-emerald-600 to-teal-500 shadow-emerald-600/30 hover:opacity-90"
                      }`}
                    >
                      {loading ? (
                        <>
                          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                          <span>Traitement en cours...</span>
                        </>
                      ) : (
                        <>
                          <span>
                            {optimizationMode === "fast"
                              ? "✨ Optimiser (Rapide)"
                              : optimizationMode === "ai"
                              ? "🤖 Optimiser avec Ollama"
                              : "🚀 Lancer Pipeline Hybride"}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* UNIFIED RESULT CARD */}
              {result && (
                <div className="rounded-2xl border border-indigo-500/40 bg-slate-900/90 p-6 shadow-2xl backdrop-blur-md space-y-4 animate-in fade-in slide-in-from-top-4 duration-300">
                  {/* Result Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-400 animate-ping" />
                      <span className="font-bold text-sm text-white">Résultat de l'Optimisation</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                          result.engine === "fast"
                            ? "bg-cyan-500/10 text-cyan-300 border-cyan-500/30"
                            : result.engine === "ai"
                            ? "bg-violet-500/10 text-violet-300 border-violet-500/30"
                            : "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                        }`}
                      >
                        {result.engine === "fast"
                          ? "⚡ Moteur Heuristique"
                          : result.engine === "ai"
                          ? "🤖 LLM Ollama"
                          : "🚀 Hybride (Heuristique + IA)"}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleReplaceInputWithOutput}
                        title="Remplacer le prompt d'entrée par ce résultat"
                        className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-xs text-slate-300 hover:bg-slate-700 hover:text-white transition"
                      >
                        {copiedInput ? "✓ Remplacé !" : "🔄 Remplacer l'entrée"}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopy(result.opt_prompt)}
                        className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-500 transition shadow"
                      >
                        {copied ? "✓ Copié !" : "📋 Copier"}
                      </button>
                    </div>
                  </div>

                  {/* 4 Metric Pill Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-xs">
                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                      <span className="block text-[10px] text-slate-400 uppercase font-sans">
                        Tokens Économisés
                      </span>
                      <span className="text-base font-bold text-emerald-400 mt-0.5 block">
                        +{result.tokensSaved} tokens
                      </span>
                    </div>

                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                      <span className="block text-[10px] text-slate-400 uppercase font-sans">
                        Taux de Réduction
                      </span>
                      <span className="text-base font-bold text-cyan-400 mt-0.5 block">
                        -{result.savingsPercentage}%
                      </span>
                    </div>

                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                      <span className="block text-[10px] text-slate-400 uppercase font-sans">
                        Tokens Avant → Après
                      </span>
                      <span className="text-xs font-bold text-slate-200 mt-1 block">
                        {result.rawTokensEstimate} →{" "}
                        <span className="text-emerald-400">{result.optTokensEstimate}</span>
                      </span>
                    </div>

                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                      <span className="block text-[10px] text-slate-400 uppercase font-sans">
                        Temps d'exécution
                      </span>
                      <span className="text-base font-bold text-purple-400 mt-0.5 block">
                        {result.timeTakenMs ? `${result.timeTakenMs}ms` : "< 10ms"}
                      </span>
                    </div>
                  </div>

                  {/* The Optimized Output Box */}
                  <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                    <pre className="font-mono text-xs text-emerald-300 whitespace-pre-wrap leading-relaxed select-all">
                      {result.opt_prompt}
                    </pre>
                  </div>
                </div>
              )}
            </div>

            {/* Side Panel: Rules & Engine Settings (4 cols) */}
            <div className="lg:col-span-4 space-y-6">
              {/* Active Engine Card */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-xl backdrop-blur-md space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2 border-b border-slate-800 pb-2.5">
                  <span>⚙️</span> Détails du Mode Choisi
                </h3>

                {optimizationMode === "fast" && (
                  <div className="text-xs text-slate-400 space-y-2">
                    <p className="font-semibold text-cyan-300">⚡ Moteur Heuristique Pure :</p>
                    <p>
                      Applique des expressions régulières et règles d'épuration déterministes.
                      Aucun appel externe, exécution locale instantanée en moins de 5 millisecondes.
                    </p>
                    <div className="rounded-lg bg-cyan-950/30 border border-cyan-800/40 p-2.5 text-[11px] text-cyan-200">
                      ✓ Idéal pour : requêtes API, logs, UUIDs, URLs de buckets, prompts avec
                      politesse excessive.
                    </div>
                  </div>
                )}

                {optimizationMode === "ai" && (
                  <div className="text-xs text-slate-400 space-y-2">
                    <p className="font-semibold text-violet-300">🤖 Intelligence Artificielle (Ollama) :</p>
                    <p>
                      Exécute un modèle LLM local (Qwen Coder) via LangChain & LangGraph pour
                      réécrire le code avec des variables et fonctions concises (`f1`, `v1`).
                    </p>
                    <div className="rounded-lg bg-violet-950/30 border border-violet-800/40 p-2.5 text-[11px] text-violet-200">
                      ✓ Idéal pour : code source verbeux, fonctions longues, logique algorithmique.
                    </div>
                  </div>
                )}

                {optimizationMode === "hybrid" && (
                  <div className="text-xs text-slate-400 space-y-2">
                    <p className="font-semibold text-emerald-300">🚀 Pipeline Hybride (Complet) :</p>
                    <p>
                      Passe d'abord le prompt dans le nettoyeur de bruit heuristique, puis envoie la
                      version allégée au LLM pour la restructuration sémantique.
                    </p>
                    <div className="rounded-lg bg-emerald-950/30 border border-emerald-800/40 p-2.5 text-[11px] text-emerald-200">
                      ✓ Idéal pour : taux de compression maximal combinant les 2 méthodes.
                    </div>
                  </div>
                )}
              </div>

              {/* Heuristic Filter Options Panel */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-xl backdrop-blur-md space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2 border-b border-slate-800 pb-2.5">
                  <span>🛠️</span> Filtres Heuristiques Actifs
                </h3>
                <p className="text-[11px] text-slate-400">
                  Actifs pour les modes <strong>Rapide</strong> et <strong>Hybride</strong> :
                </p>

                <div className="space-y-2 text-xs text-slate-300">
                  <label className="flex items-start gap-2.5 rounded-lg border border-slate-800/80 bg-slate-950/60 p-2.5 cursor-pointer hover:border-slate-700">
                    <input
                      type="checkbox"
                      checked={options.replaceUuids}
                      onChange={(e) =>
                        setOptions({ ...options, replaceUuids: e.target.checked })
                      }
                      className="rounded text-indigo-600 mt-0.5"
                    />
                    <div>
                      <span className="font-semibold block text-slate-200">UUIDs → Short IDs</span>
                      <span className="text-[10px] text-slate-500">
                        Remplace les UUID 36 car. par des handles courts
                      </span>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 rounded-lg border border-slate-800/80 bg-slate-950/60 p-2.5 cursor-pointer hover:border-slate-700">
                    <input
                      type="checkbox"
                      checked={options.shortenUrls}
                      onChange={(e) =>
                        setOptions({ ...options, shortenUrls: e.target.checked })
                      }
                      className="rounded text-indigo-600 mt-0.5"
                    />
                    <div>
                      <span className="font-semibold block text-slate-200">Raccourcir les URLs</span>
                      <span className="text-[10px] text-slate-500">
                        Tronque signatures S3 et paramètres verbeux
                      </span>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 rounded-lg border border-slate-800/80 bg-slate-950/60 p-2.5 cursor-pointer hover:border-slate-700">
                    <input
                      type="checkbox"
                      checked={options.reduceTimestamps}
                      onChange={(e) =>
                        setOptions({ ...options, reduceTimestamps: e.target.checked })
                      }
                      className="rounded text-indigo-600 mt-0.5"
                    />
                    <div>
                      <span className="font-semibold block text-slate-200">
                        Simplifier Horodatages
                      </span>
                      <span className="text-[10px] text-slate-500">
                        Supprime millisecondes et ISO inutiles
                      </span>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 rounded-lg border border-slate-800/80 bg-slate-950/60 p-2.5 cursor-pointer hover:border-slate-700">
                    <input
                      type="checkbox"
                      checked={options.normalizeWhitespace}
                      onChange={(e) =>
                        setOptions({ ...options, normalizeWhitespace: e.target.checked })
                      }
                      className="rounded text-indigo-600 mt-0.5"
                    />
                    <div>
                      <span className="font-semibold block text-slate-200">Normaliser Espaces</span>
                      <span className="text-[10px] text-slate-500">
                        Fusionne espaces multiples et sauts excessifs
                      </span>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 rounded-lg border border-slate-800/80 bg-slate-950/60 p-2.5 cursor-pointer hover:border-slate-700">
                    <input
                      type="checkbox"
                      checked={options.removeRedundancy}
                      onChange={(e) =>
                        setOptions({ ...options, removeRedundancy: e.target.checked })
                      }
                      className="rounded text-indigo-600 mt-0.5"
                    />
                    <div>
                      <span className="font-semibold block text-slate-200">Anti-Redondance</span>
                      <span className="text-[10px] text-slate-500">
                        Élimine politesse et préfixes répétés
                      </span>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 rounded-lg border border-slate-800/80 bg-slate-950/60 p-2.5 cursor-pointer hover:border-slate-700">
                    <input
                      type="checkbox"
                      checked={options.cleanUnicode}
                      onChange={(e) =>
                        setOptions({ ...options, cleanUnicode: e.target.checked })
                      }
                      className="rounded text-indigo-600 mt-0.5"
                    />
                    <div>
                      <span className="font-semibold block text-slate-200">Nettoyage Unicode</span>
                      <span className="text-[10px] text-slate-500">
                        Supprime zero-width spaces et smart quotes
                      </span>
                    </div>
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: PORTFOLIO / HISTORIQUE */}
      {activeTab === "portfolio" && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-xl backdrop-blur-sm">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-bold text-white">📊 Portfolio d'Optimisation</h2>
              <p className="text-xs text-slate-400">Suivi de vos gains de tokens et sessions récentes</p>
            </div>
          </div>

          {sessions.length === 0 ? (
            <div className="p-12 text-center text-slate-500 text-sm">
              Aucune session enregistrée pour le moment.
            </div>
          ) : (
            <div className="space-y-4">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 transition hover:border-slate-700"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/60 pb-2.5 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-indigo-300">
                        {s.model?.name || "Modèle Standard"}
                      </span>
                      <span className="text-slate-600">•</span>
                      <span className="text-slate-400">
                        {new Date(s.time).toLocaleDateString("fr-FR")} à{" "}
                        {new Date(s.time).toLocaleTimeString("fr-FR")}
                      </span>
                    </div>

                    <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-bold text-emerald-400 border border-emerald-500/20">
                      +{s.tokensSaved} tokens économisés
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3 text-xs">
                    <div className="rounded-lg bg-slate-900/80 p-3 border border-slate-800/80">
                      <span className="font-bold text-slate-500 block mb-1">Prompt Brut :</span>
                      <p className="font-mono text-slate-400 whitespace-pre-wrap line-clamp-3">
                        {s.raw_prompt}
                      </p>
                    </div>

                    <div className="rounded-lg bg-indigo-950/30 p-3 border border-indigo-500/20">
                      <span className="font-bold text-indigo-400 block mb-1">Prompt Optimisé :</span>
                      <p className="font-mono text-emerald-200 whitespace-pre-wrap line-clamp-3">
                        {s.opt_prompt}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
