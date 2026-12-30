/** The video window as steps, left to right. Every tool sits in one step and says in one line what it does. */
export type StepTool = 'add' | 'plan' | 'review' | 'script' | 'voice' | 'look' | 'ai' | 'edit' | 'chat' | 'from' | 'check' | 'finish';
export interface Step { id: string; label: string; hint: string; tools: Array<{ id: StepTool; label: string; does: string }> }

export const STEPS: Step[] = [
  { id: 'add', label: 'Add', hint: 'Choose what goes in the video', tools: [
    { id: 'add', label: 'Add to the Reel', does: 'Choose what goes in the video: slides, trailer shots, your own videos, texts, a cover and more.' },
  ] },
  { id: 'plan', label: 'Plan', hint: 'Let the AI plan the video, or write it yourself', tools: [
    { id: 'plan', label: 'Plan', does: 'The AI plans the whole video from your pictures and your opinion. You check the plan before it goes on the timeline.' },
    { id: 'review', label: 'My review', does: 'Write or say what you think of the film. “Edit it for me” builds the video around it.' },
    { id: 'script', label: 'Script', does: 'Writes a script about the film for you to read out or show as texts.' },
  ] },
  { id: 'sound', label: 'Voice & sound', hint: 'Your voice, music and volume', tools: [
    { id: 'voice', label: 'My voice', does: 'Record your own voice, part by part, while the picture shows.' },
    { id: 'look', label: 'Sound', does: 'Add music, set the trailer volume, and set how the whole Reel looks and changes between parts.' },
  ] },
  { id: 'edit', label: 'Edit', hint: 'Change the video: by AI, by hand or by asking', tools: [
    { id: 'ai', label: 'AI & styles', does: 'The AI edits everything on your timeline for you, or gives it a ready style.' },
    { id: 'edit', label: 'Edit by hand', does: 'Click a block on the timeline below, then change its look, movement, text or speed here.' },
    { id: 'chat', label: 'Ask the editor', does: 'Type what you want changed, in Tamil or English. Nothing changes until you agree.' },
    { id: 'from', label: 'From a Reel', does: 'Copy the editing style of a Reel you like onto your video.' },
  ] },
  { id: 'finish', label: 'Finish', hint: 'Check it and send it to your phone', tools: [
    { id: 'check', label: 'Check', does: 'Finds mistakes before you export: cut-off words, repeats, missing files and sound over your voice.' },
    { id: 'finish', label: 'Export', does: 'Make the video, then download it or send it to your phone.' },
  ] },
];
