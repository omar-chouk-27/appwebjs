from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_ollama import ChatOllama
from langgraph.graph import START, MessagesState, StateGraph

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SYSTEM_PROMPT = """You are an expert prompt and code token optimizer. Your job is to rewrite the input to use the minimum possible number of tokens while preserving 100% of the functional logic, variables, and core requirements.

CRITICAL RULES:
1. ALWAYS output the actual rewritten code or prompt. NEVER output an empty response or only statistics.
2. DO NOT include markdown code fences (no ```python or ```), DO NOT invent example usages, and DO NOT add conversational explanations.
3. For code:
   - Rename functions to concise names: f1, f2, etc.
   - Rename variables and parameters to short names: v1, v2, v3, etc.
   - Remove all comments (#) and blank lines.
   - Use compact syntax (one-liners, ternary expressions).
4. For text and instructions:
   - Discard greetings, polite fillers, and repetitive context.
   - Retain the core task/question in concise telegraphic style.
   - Keep any identifiers or handles (e.g. id-1001, id-1002).

OUTPUT:
Return ONLY the direct optimized text/code.
"""

def clean_model_output(text: str) -> str:
    cleaned = text.strip()
    lines = cleaned.splitlines()
    # Strip trailing TOKENS SAVED lines
    while lines and ("TOKENS SAVED" in lines[-1].upper() or not lines[-1].strip()):
        lines.pop()
    # Strip markdown code fence lines
    if lines and lines[0].strip().startswith("```"):
        lines.pop(0)
    while lines and lines[-1].strip().startswith("```"):
        lines.pop()
    result = "\n".join(lines).strip()
    return result if result else text.strip()

class AgentState(MessagesState):
    pass

def get_ollama_model():
    import urllib.request, json
    try:
        with urllib.request.urlopen("http://localhost:11434/api/tags", timeout=2) as resp:
            data = json.loads(resp.read().decode())
            names = [m.get("name") for m in data.get("models", [])]
            for preferred in ["qwen2.5-coder:7b", "qwen2.5:1.5b", "qwen2.5:latest"]:
                if preferred in names:
                    return preferred
            if names:
                return names[0]
    except Exception:
        pass
    return "qwen2.5:1.5b"

SELECTED_MODEL = get_ollama_model()

llm = ChatOllama(
    model=SELECTED_MODEL,
    base_url="http://localhost:11434",
    temperature=0.0,
)

def llm_node(state: AgentState):
    response = llm.invoke(state["messages"])
    return {"messages": [response]}

graph = StateGraph(AgentState)
graph.add_node("llm", llm_node)
graph.add_edge(START, "llm")

agent_graph = graph.compile()

class OptimizeRequest(BaseModel):
    prompt: str

@app.post("/optimize")
def optimize(data: OptimizeRequest):
    try:
        result = agent_graph.invoke({
            "messages": [
                SystemMessage(content=SYSTEM_PROMPT),
                HumanMessage(content=data.prompt),
            ]
        })

        raw_output = result["messages"][-1].content
        optimized = clean_model_output(raw_output)

        return {
            "optimizedPrompt": optimized
        }

    except Exception as error:
        raise HTTPException(status_code=500, detail=str(error))