// Internal AI-SE drafting convention. External skill formats need independent review.
export function versionOf(body){
  const heading=body.split(/\r?\n/)[7]??''
  return heading.match(/^((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-draft\.[a-f0-9]{20})?(?: 第[1-9]\d*稿)?) (?=審査候補|追試用)/)?.[1]??null
}
export function versionReview(before,after,history=[]){
  const previous=versionOf(before),candidate=versionOf(after)
  return {previous,candidate,needsNewLabel:!candidate||candidate===previous||history.includes(candidate),
    publicationApproved:false}
}
