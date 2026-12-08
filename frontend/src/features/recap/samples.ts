import type { RecapScene } from '@/api'

/** One scene for every block, so the animations can be looked at without making a recap (no sound). */
const S = (block: string, data: Record<string, unknown>, seconds = 6, extra = false): Omit<RecapScene, 'index'> => ({ block, data, narration: `This is a silent preview of the ${block} scene. Real recaps are narrated, with the words shown here as they are spoken.`, seconds, extra })

export const SAMPLE_SCENES: RecapScene[] = ([
  S('title', { title: 'How cells make energy', subtitle: 'From sugar to ATP, in six steps' }, 5),
  S('bullets', { title: 'Why cells need energy', items: [{ head: 'Movement', text: 'Muscles contract using ATP' }, { head: 'Building', text: 'Making proteins and DNA' }, { head: 'Transport', text: 'Pumping ions across membranes' }] }),
  S('definition', { term: 'ATP', meaning: 'The small molecule cells use as ready-to-spend energy.', example: 'Like a charged battery: spend it, and it becomes ADP until recharged.' }),
  S('flow', { title: 'Cellular respiration', steps: [{ label: 'Glucose in', detail: 'Sugar enters the cell' }, { label: 'Glycolysis', detail: 'Split into two pyruvate' }, { label: 'Krebs cycle', detail: 'Releases carbon dioxide' }, { label: 'Electron chain', detail: 'Makes most of the ATP' }] }),
  S('cycle', { title: 'The ATP cycle', steps: [{ label: 'ATP' }, { label: 'Energy released' }, { label: 'ADP + phosphate' }, { label: 'Recharged' }] }),
  S('timeline', { title: 'Discovery of ATP', events: [{ when: '1929', label: 'Found in muscle' }, { when: '1941', label: 'Named the energy currency' }, { when: '1978', label: 'Mitchell wins the Nobel Prize' }, { when: 'Today', label: 'Still studied' }] }),
  S('compare', { title: 'Aerobic vs anaerobic', left: { name: 'Aerobic', points: ['Needs oxygen', 'About 30 ATP', 'Slower, lasts long'] }, right: { name: 'Anaerobic', points: ['No oxygen', '2 ATP', 'Fast, tires quickly'] } }),
  S('equation', { title: 'The overall reaction', steps: [{ latex: 'C_6H_{12}O_6 + 6O_2 \\rightarrow 6CO_2 + 6H_2O', note: 'Glucose and oxygen in' }, { latex: '\\Delta G = -686\\ \\text{kcal/mol}', note: 'Energy is released' }] }),
  S('equation', { title: 'Broken maths still shows', steps: [{ latex: 'm_{\\text{language}} \\uparrow \\Rightarrow \\text{score}\\uparrow \\frac{', note: 'Not valid LaTeX' }] }),
  S('chart', { title: 'ATP per stage', kind: 'bar', unit: '', points: [{ label: 'Glycolysis', value: 2 }, { label: 'Krebs', value: 2 }, { label: 'Electron chain', value: 26 }] }),
  S('chart', { title: 'Heart rate during effort', kind: 'line', unit: 'bpm', points: [{ label: 'Rest', value: 65 }, { label: '2 min', value: 110 }, { label: '5 min', value: 145 }, { label: '10 min', value: 160 }] }),
  S('hierarchy', { title: 'Organelles', root: 'Cell', children: [{ label: 'Energy production', children: ['Mitochondria in animal cells', 'Chloroplast in plants'] }, { label: 'Control', children: ['Nucleus'] }, { label: 'Transport and packaging', children: ['Golgi apparatus', 'Endoplasmic reticulum', 'Vesicles'] }] }),
  S('conceptmap', { center: 'Mitochondria', nodes: [{ label: 'Makes ATP', note: 'the power' }, { label: 'Own DNA', note: 'from the mother' }, { label: 'Double membrane', note: 'folds: cristae' }, { label: 'Krebs cycle', note: 'in the matrix' }, { label: 'Many in muscle', note: 'high demand' }] }),
  S('beforeafter', { title: 'After a meal', before: { label: 'Before', text: 'Blood sugar is low and cells are short of fuel.' }, after: { label: 'After', text: 'Glucose enters cells and ATP production rises.' } }),
  S('analogy', { title: 'A cell is like a city', left_name: 'The city', right_name: 'The cell', pairs: [{ a: 'Power plant', b: 'Mitochondria' }, { a: 'City hall', b: 'Nucleus' }, { a: 'Roads', b: 'Endoplasmic reticulum' }] }),
  S('stat', { value: 38, prefix: '', suffix: ' ATP', caption: 'The most one glucose molecule can yield' }, 7),
  S('recall', { question: 'Which stage makes most of the ATP?', answer: 'The electron transport chain, with about 26 of the 30.' }, 12),
  S('custom', { title: 'A drawn picture', svg: '<svg viewBox="0 0 800 450"><g class="step"><circle cx="200" cy="225" r="90" fill="#e8e4f8" stroke="#4f3fc4" stroke-width="5"/><text x="200" y="235" text-anchor="middle" font-size="28" fill="#1c1b19">Sun</text></g><g class="step"><line x1="300" y1="225" x2="480" y2="225" stroke="#4f3fc4" stroke-width="6"/><text x="390" y="205" text-anchor="middle" font-size="24" fill="#1c1b19">light</text></g><g class="step"><rect x="500" y="170" width="200" height="110" rx="20" fill="#e5f2ea" stroke="#2e7d5b" stroke-width="5"/><text x="600" y="235" text-anchor="middle" font-size="28" fill="#1c1b19">Leaf</text></g></svg>' }),
  S('bullets', { title: 'Going further', items: [{ head: 'Fat', text: 'Gives more ATP than sugar' }, { head: 'Exercise', text: 'Grows more mitochondria' }] }, 8, true),
  S('pipeline', { title: 'Document ingestion pipeline', source: { label: 'Thousands of PDFs and web pages', item: 'document' }, stages: [
    { label: 'Load and parse', detail: 'Reads every file and pulls out clean text', item: 'document', inside: [{ label: 'Detect format', detail: 'PDF, HTML, Word or scanned image' }, { label: 'Extract text', detail: 'Keep headings, tables and reading order' }, { label: 'Clean up', detail: 'Remove headers, footers and duplicate pages' }], tools: ['Unstructured', 'PyMuPDF'] },
    { label: 'Chunk', detail: 'Splits text into passages a model can use', item: 'chunks', inside: [{ label: 'Split by structure', detail: 'Break at headings and paragraphs first' }, { label: 'Size and overlap', detail: 'About 500 tokens with a small overlap' }, { label: 'Attach metadata', detail: 'Source, page and section travel with each chunk' }], tools: ['LangChain splitters'] },
    { label: 'Embed', detail: 'Turns each chunk into a vector of numbers', item: 'vectors', inside: [{ label: 'Batch the chunks', detail: 'Send hundreds at once to keep it fast' }, { label: 'Embedding model', detail: 'Similar meanings land close together' }], tools: ['text-embedding-3', 'BGE'] },
    { label: 'Index', detail: 'Stores vectors so search is instant', item: 'vectors', inside: [{ label: 'Write vectors', detail: 'Upsert with their metadata and IDs' }, { label: 'Build the index', detail: 'An approximate nearest-neighbour graph' }], tools: ['pgvector', 'Pinecone'] }], output: { label: 'Searchable knowledge base', item: 'vectors' } }, 30),
  S('layers', { title: 'Layers of a RAG system', layers: [
    { name: 'Application', role: 'The chat screen or API the user talks to', parts: ['Chat UI', 'API'] },
    { name: 'Orchestration', role: 'Decides what to do next and calls the other layers', parts: ['Router', 'Prompt builder', 'Agent loop'] },
    { name: 'Retrieval', role: 'Finds the passages most relevant to the question', parts: ['Retriever', 'Reranker'] },
    { name: 'Storage', role: 'Keeps the vectors and original documents', parts: ['Vector DB', 'Object store'] }], flows: [{ from: 0, to: 1, label: 'question' }, { from: 1, to: 2, label: 'search query' }, { from: 2, to: 3, label: 'lookup' }, { from: 3, to: 1, label: 'passages' }] }, 18),
  S('cards', { title: 'The four main ideas', cards: [
    { term: 'Chunking', meaning: 'Splitting a long document into small passages so each one can be found and used on its own.', example: 'A 40-page PDF becomes about 200 chunks.' },
    { term: 'Embedding', meaning: 'Turning a passage into a list of numbers so that passages with similar meaning end up close together.', example: 'The sentences about cats and kittens land near each other.' },
    { term: 'Retrieval', meaning: 'Finding the few passages that are closest in meaning to the question being asked.' },
    { term: 'Generation', meaning: 'The language model writes the answer using only the passages it was handed.', example: 'It can cite which passage it used.' }] }, 14),
  S('cards', { title: 'Six terms to know', cards: [
    { term: 'Token', meaning: 'A piece of text, about three quarters of a word, that a model reads at a time.' },
    { term: 'Context window', meaning: 'How much text a model can look at in one go, counted in tokens.' },
    { term: 'Prompt', meaning: 'The instructions and material you hand the model before it answers.' },
    { term: 'Temperature', meaning: 'A dial for randomness: low is steady and precise, high is varied and creative.' },
    { term: 'Hallucination', meaning: 'A confident answer that is not supported by the material or by facts.' },
    { term: 'Fine-tuning', meaning: 'Training a model a little more on your own examples so it changes its habits.' }] }, 14),
  S('statement', { statement: 'Energy is never created or destroyed, only changed from one form to another.', emphasis: ['never', 'changed'], caption: 'This one rule explains every step of respiration.' }, 8),
  S('code', { title: 'Reading a file safely', language: 'python', code: 'from pathlib import Path\n\ndef read_notes(name):\n    path = Path(name)\n    if not path.exists():\n        return []\n    text = path.read_text()\n    return text.splitlines()\n\nlines = read_notes("notes.txt")\nprint(len(lines))', steps: [
    { lines: [1], note: 'Import Path, the modern way to work with file names.' },
    { lines: [3, 4, 5, 6], note: 'Build the path and return early if the file is missing.' },
    { lines: [7, 8], note: 'Read all the text and split it into a list of lines.' },
    { lines: [10, 11], note: 'Call the function and print how many lines came back.' }] }, 16),
  S('table', { title: 'Choosing a database', columns: ['Best for', 'Scales', 'Query style'], highlight: 2, rows: [
    { label: 'PostgreSQL', cells: ['Reliable all-round data', 'Vertically, then replicas', 'SQL'] },
    { label: 'MongoDB', cells: ['Flexible documents', 'Horizontally by sharding', 'JSON queries'] },
    { label: 'pgvector', cells: ['Similarity search over embeddings', 'Same as PostgreSQL', 'SQL with a distance operator'] },
    { label: 'Redis', cells: ['Fast caches and queues', 'In memory, clustered', 'Key commands'] }] }, 14),
  S('steps', { title: 'Solving a linear equation', problem: 'Solve 3x + 2 = 11 for x', steps: [
    { line: '3x + 2 = 11', why: 'Start with the equation as given.' },
    { line: '3x = 11 - 2', why: 'Move the 2 across by subtracting it from both sides.' },
    { line: '3x = 9', why: 'Simplify the right-hand side.' },
    { line: 'x = 9 / 3', why: 'Divide both sides by 3 to isolate x.' }], result: 'x = 3' }, 16),
  S('venn', { title: 'Viruses and bacteria', sets: [{ name: 'Viruses', only: ['Need a host cell', 'Much smaller'] }, { name: 'Bacteria', only: ['Living cells', 'Treated with antibiotics'] }], shared: ['Can cause disease', 'Spread between people'] }, 12),
  S('venn', { title: 'Three kinds of learning', sets: [{ name: 'Supervised', only: ['Labelled data'] }, { name: 'Unsupervised', only: ['Finds clusters'] }, { name: 'Reinforcement', only: ['Rewards'] }], shared: ['Learn from data'] }, 12),
  S('sketch', { title: 'How a web request travels', nodes: [
    { label: 'Browser', note: 'asks for a page', shape: 'box' }, { label: 'DNS', note: 'finds the address', shape: 'circle' }, { label: 'Server', note: 'builds the reply', shape: 'box' },
    { label: 'Database', note: 'holds the data', shape: 'cylinder' }, { label: 'Cache', note: 'remembers answers', shape: 'cylinder' }], links: [
    { from: 0, to: 1, label: 'where is it?' }, { from: 1, to: 2, label: 'address' }, { from: 2, to: 3, label: 'query' }, { from: 3, to: 4, label: 'store' }] }, 16),
  S('takeaways', { title: 'Remember this', items: ['ATP is the cell’s energy currency', 'Most ATP comes from the electron chain', 'Oxygen is what keeps it running'] }),
] as Omit<RecapScene, 'index'>[]).map((s, index) => ({ ...s, index }))
