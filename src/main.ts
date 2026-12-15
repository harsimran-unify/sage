import './styles/main.css';
import '@fontsource-variable/jetbrains-mono';
import { renderAtlas } from './atlas/atlas';
import { contentErrors, getTopic } from './content/registry';
import { destroyAllStages } from './engine/scene';
import { LessonPlayer } from './lesson/player';
import { renderExercise, renderPracticeList } from './practice/practice';
import { parseRoute, type Route } from './router';
import { mountSearch } from './search';
import { applyTheme } from './state/theme';
import { renderTopic } from './topic/topic';
import { escapeHtml } from './ui/dom';
import { mountShell, setPageMode } from './ui/shell';

applyTheme();

const search = mountSearch();
const shell = mountShell(() => search.open());
let player: LessonPlayer | null = null;
let playerKey = '';

function destroyPlayer(): void {
  player?.destroy();
  player = null;
  playerKey = '';
}

function errorPage(title: string, detail: string): void {
  shell.page.innerHTML = `<div class="error-page">
    <span class="eyebrow">Something is off</span>
    <h1>${escapeHtml(title)}</h1>
    <p>${detail}</p>
    <a class="btn btn--pop" href="#/">Back to the atlas</a>
  </div>`;
  setPageMode('paper');
}

function render(): void {
  const route: Route = parseRoute();
  try {
    if (contentErrors.length) {
      errorPage('The content did not validate', `<pre class="error-detail">${escapeHtml(contentErrors.join('\n'))}</pre>`);
      return;
    }

    if (route.view === 'atlas') {
      destroyPlayer();
      destroyAllStages();
      setPageMode('atlas');
      renderAtlas(shell.page);
      document.title = 'Sage — learn anything by stepping through it';
      window.scrollTo(0, 0);
      return;
    }

    setPageMode('paper');

    if (route.view === 'lesson') {
      const entry = getTopic(route.topic);
      const lesson = entry?.lessonById.get(route.lesson);
      if (!entry || !lesson) {
        errorPage('That lesson is not in the atlas', '<p>The topic or lesson id does not exist. It may have been renamed.</p>');
        return;
      }
      const key = `${route.topic}/${route.lesson}`;
      if (player && playerKey === key) {
        player.setStep(route.step);
        return;
      }
      destroyPlayer();
      destroyAllStages();
      shell.page.replaceChildren();
      player = new LessonPlayer(shell.page, route.topic, route.lesson, route.step);
      playerKey = key;
      window.scrollTo(0, 0);
      return;
    }

    destroyPlayer();
    destroyAllStages();
    window.scrollTo(0, 0);

    if (route.view === 'topic') {
      renderTopic(shell.page, route.topic);
      const entry = getTopic(route.topic);
      document.title = entry ? `${entry.topic.title} · Sage` : 'Topic not found · Sage';
    } else if (route.view === 'practice') {
      renderPracticeList(shell.page, route.topic);
      const entry = getTopic(route.topic);
      document.title = entry ? `Practice · ${entry.topic.title} · Sage` : 'Practice · Sage';
    } else if (route.view === 'exercise') {
      renderExercise(shell.page, route.topic, route.id);
    } else {
      errorPage('That page does not exist', 'The link may be old. The atlas is one click away.');
    }
  } catch (error) {
    console.error(error);
    errorPage('The page failed to render', `<pre class="error-detail">${escapeHtml(String(error))}</pre>`);
  }
}

window.addEventListener('hashchange', render);
window.addEventListener('resize', () => {
  const layout =
    innerWidth >= 1200 && innerHeight >= 560 ? 'desktop'
    : innerWidth >= 900 ? 'tablet'
    : 'stack';
  document.documentElement.dataset.layout = layout;
});

render();
