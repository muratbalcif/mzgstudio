/** Legal documents accept headings, paragraphs, and unordered lists; all text is escaped by React. */
export function LegalMarkdown({ source }: { source: string }) {
  return source.split(/\r?\n\s*\r?\n/).filter((block)=>block.trim()).map((block,index)=>{
    const lines=block.split(/\r?\n/);
    const heading=lines.length===1 && /^#{1,3}\s+(.+)$/.exec(block);
    if(heading)return <h2 key={index}>{heading[1]}</h2>;
    if(lines.every((line)=>/^\s*[-*]\s+/.test(line)))return <ul key={index}>{lines.map((line,i)=><li key={i}>{line.replace(/^\s*[-*]\s+/,"")}</li>)}</ul>;
    return <p key={index}>{block}</p>;
  });
}
