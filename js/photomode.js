// A picture of the game without the controls, saved or shared from the phone.
const two = n => String(n).padStart(2, '0');
export const photoName = d => `rimavska-sobota-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.jpg`;
export const dataUrlBytes = url => Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), c => c.charCodeAt(0));

export function setupPhotoMode(renderer, scene, camera, ui) {
  const $ = id => document.getElementById(id);
  const set = on => { document.body.classList.toggle('photo', on); $('photobar').hidden = !on; };
  $('photoBtn').addEventListener('click', () => { set(true); ui.toast('Potiahni prstom a nastav si záber'); });
  $('photoBack').addEventListener('click', () => set(false));
  $('photoSave').addEventListener('click', async () => {
    renderer.render(scene, camera);     // draw and read in the same task, or the picture comes out empty
    const file = new File([dataUrlBytes(renderer.domElement.toDataURL('image/jpeg', .92))], photoName(new Date()), { type: 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a'), url = URL.createObjectURL(file);
    a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });
}
