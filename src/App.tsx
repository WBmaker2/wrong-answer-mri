import { Component, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import type { Role } from './lib/api';
import { ToastProvider } from './components/ui/Toast';
import { TeacherLayout, StudentLayout } from './components/ui/Shell';
import Landing from './pages/Landing';
import Join from './pages/Join';
import TeacherLogin from './pages/TeacherLogin';
import NotFound from './pages/NotFound';
import StudentHome from './pages/student/Home';
import ProblemList from './pages/student/ProblemList';
import Intake from './pages/student/Intake';
import Scan from './pages/student/Scan';
import Report from './pages/student/Report';
import Retest from './pages/student/Retest';
import History from './pages/student/History';
import TeacherDashboard from './pages/teacher/Dashboard';
import ProblemBank from './pages/teacher/ProblemBank';
import ProblemEditor from './pages/teacher/ProblemEditor';
import TeacherScans from './pages/teacher/Scans';
import ScanDetail from './pages/teacher/ScanDetail';
import StudentRecord from './pages/teacher/StudentRecord';
import TeacherSettings from './pages/teacher/Settings';
import PilotPage from './pages/teacher/PilotPage';

function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { role: current } = useAuth();
  if (current !== role) {
    return <Navigate to={role === 'student' ? '/join' : '/login'} replace />;
  }
  return <>{children}</>;
}

function FontPreference() {
  useEffect(() => {
    try {
      const saved = localStorage.getItem('mri.font');
      document.documentElement.dataset.font =
        saved === 'lg' || saved === 'xl' ? saved : 'md';
    } catch {
      document.documentElement.dataset.font = 'md';
    }
  }, []);
  return null;
}

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[mri] render error', error.name, info.componentStack?.slice(0, 400));
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="app-error container">
          <div className="panel panel--paper app-error__panel">
            <h1>화면을 그리다가 문제가 생겼어요</h1>
            <p>새로고침하면 대부분 해결돼요. 계속되면 선생님께 알려주세요.</p>
            <button type="button" className="btn btn--primary btn--md" onClick={() => window.location.reload()}>
              새로고침
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <ToastProvider>
            <FontPreference />
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/join" element={<Join />} />
              <Route path="/login" element={<TeacherLogin />} />

              <Route
                path="/student"
                element={
                  <RequireRole role="student">
                    <StudentLayout />
                  </RequireRole>
                }
              >
                <Route index element={<StudentHome />} />
                <Route path="problems" element={<ProblemList />} />
                <Route path="intake/:problemId" element={<Intake />} />
                <Route path="scan/:sessionId" element={<Scan />} />
                <Route path="report/:sessionId" element={<Report />} />
                <Route path="retest/:sessionId" element={<Retest />} />
                <Route path="history" element={<History />} />
              </Route>

              <Route
                path="/teacher"
                element={
                  <RequireRole role="teacher">
                    <TeacherLayout />
                  </RequireRole>
                }
              >
                <Route index element={<TeacherDashboard />} />
                <Route path="problems" element={<ProblemBank />} />
                <Route path="problems/new" element={<ProblemEditor />} />
                <Route path="problems/:problemId" element={<ProblemEditor />} />
                <Route path="scans" element={<TeacherScans />} />
                <Route path="scans/:sessionId" element={<ScanDetail />} />
                <Route path="pilot" element={<PilotPage />} />
                <Route path="students/:uid" element={<StudentRecord />} />
                <Route path="settings" element={<TeacherSettings />} />
              </Route>

              <Route path="*" element={<NotFound />} />
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
