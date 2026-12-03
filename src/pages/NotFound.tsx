import { Link } from 'react-router-dom';
import { PublicFooter, PublicHeader } from '../components/ui/Shell';
import { buttonClass } from '../components/ui/Button';
import { Icon } from '../components/Icon';
import { Omi } from '../components/Omi';
import { useDocumentTitle, useScrollTop } from '../lib/utils';

export default function NotFound() {
  useDocumentTitle('페이지를 찾을 수 없어요');
  useScrollTop();
  return (
    <div className="public-page">
      <a className="skip-link" href="#main">
        본문으로 건너뛰기
      </a>
      <PublicHeader />
      <main id="main" tabIndex={-1} className="public-main">
        <div className="container notfound">
          <div className="notfound__omi">
            <Omi expression="thinking" size={150} float />
          </div>
          <span className="mono notfound__code">404 · LOST SCAN</span>
          <h1>이 페이지는 스캔되지 않았어요.</h1>
          <p>주소가 바뀌었거나, 아직 만들지 않은 화면이에요. 연구소 입구로 돌아가 볼까요?</p>
          <div className="notfound__actions">
            <Link to="/" className={buttonClass({ variant: 'primary', size: 'md' })}>
              <Icon name="home" size={16} />
              연구소 입구
            </Link>
            <Link to="/join" className={buttonClass({ variant: 'secondary', size: 'md' })}>
              학급 코드로 입장
            </Link>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
