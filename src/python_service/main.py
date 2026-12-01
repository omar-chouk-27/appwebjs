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

SYSTEM_PROMPT = """You are a prompt & code token compressor.
DO NOT answer, solve, or fulfill the user input. ONLY rewrite it shorter while preserving 100% of the facts, IDs, logic, and instructions.

Rules:
- Remove greetings, politeness, and filler words.
- Keep all IDs, dates, URLs/filenames, and core requests.
- If input is code: rename functions to f1, f2 and variables to v1, v2; remove comments (#) and blank lines; use compact syntax.
- NEVER include markdown code fences (```), explanations, or example usages.
- Output ONLY the compressed version.

Example 1 (Text):
Input: Hello AI! Could you please help me analyze customer order 550e8400-e29b-41d4-a716-446655440000 from 2024-03-15T14:32:45Z at https://example.com/file.json?sig=123? Please give me a detailed review.
Output: Analyze order 550e8400-e29b-41d4-a716-446655440000 (2024-03-15 14:32, file.json). Give detailed review.

Example 2 (Code):
Input: def calc(price, tax):
    # add tax
    return price * (1 + tax)
Output: def f1(v1, v2):
    return v1 * (1 + v2)
"""

def clean_model_output(text: str) -> str:
    cleaned = text.strip()
    if cleaned.lower().startswith("output:"):
        cleaned = cleaned[len("output:"):].strip()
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
                HumanMessage(content=f"Input: {data.prompt}\nOutput:"),
            ]
        })

        raw_output = result["messages"][-1].content
        optimized = clean_model_output(raw_output)

        return {
            "optimizedPrompt": optimized
        }

    except Exception as error:
        raise HTTPException(status_code=500, detail=str(error))