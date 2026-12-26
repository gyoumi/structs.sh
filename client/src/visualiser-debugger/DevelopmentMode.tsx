import { useRef, useEffect, useReducer } from 'react';
import styles from '@/styles/DevelopmentMode.module.css';
import globalStyles from '@/styles/global.module.css';
import classNames from 'classnames';
import { Tabs, Tab } from '@/components/Tabs';
import Console from '@/visualiser-debugger/Component/Console/Console';
import { Joyride } from 'react-joyride';
import DynamicTabs from '@/components/TabResize/DynamicTabs';
import { useDebuggerStore } from '@/Services/debugger/debuggerStore';
import { ThemeProvider as MuiThemeProvider } from '@mui/material/styles';
import DevelopmentModeNavbar from '@/components/Navbars/DevelopmentModeNavbar';
import { createDebuggerTheme } from '@/structsThemes';
import { useSaveStatusStore } from './Store/saveStatusStore';
import { MobilePaneNav, tourPane } from './MobilePaneNav';
import { transition } from './mobilePane';
import Configuration from './Component/Configuration/Configuration';
import Controls from './Component/Control/Controls';
import CodeEditor from './Component/CodeEditor/CodeEditor';
import StackInspector from './Component/StackInspector/StackInspector';
import VisualizerMain from './Component/VisualizerMain';
import FileManager from './Component/FileTree/FileManager';
import { useGlobalStore } from './Store/globalStateStore';
import { useUserFsStateStore } from './Store/userFsStateStore';
import { onboardingStore, handleJoyrideCallback, OPEN_FILE_STEP } from './Store/onboardingStore';
import { ThemeProvider as CustomThemeProvider, useTheme } from './Contexts/ThemeContexts';

const DevelopmentModeContent = () => {
  const inputElement = useRef<HTMLInputElement>(null);
  const { uiState, updateCurrFocusedTab } = useGlobalStore();
  const { run, stepIndex, steps, onboardingCurrFile } = onboardingStore();
  const [pane, dispatch] = useReducer(transition, { status: 'files' });
  const active = (run ? tourPane(steps[stepIndex]?.target) : undefined) ?? pane.status;
  const file = useUserFsStateStore((state) => state.currFocusFilePath.split('/').at(-1));
  const saveStatus = useSaveStatusStore((state) => state.status);
  const { resetRootPaths } = useUserFsStateStore();
  const { darkMode } = useTheme();
  const debuggerTheme = createDebuggerTheme(darkMode);

  const scrollToBottom = () => {
    if (inputElement?.current?.parentElement) {
      const container = inputElement.current.parentElement;
      container.scrollTop = container.scrollHeight;
    }
  };

  const initialise = useDebuggerStore((state) => state.initialise);
  const close = useDebuggerStore((state) => state.close);

  useEffect(() => {
    if (onboardingCurrFile) {
      if (onboardingStore.getState().stepIndex === OPEN_FILE_STEP) {
        onboardingStore.getState().setRun(false);
        onboardingStore.getState().setStepIndex(10);
      }
    }
  }, [onboardingCurrFile]);

  useEffect(() => {
    initialise();
    return close;
  }, [initialise, close]);

  const handleClickStart = (event: React.MouseEvent<HTMLElement>) => {
    event.preventDefault();
    resetRootPaths();
    onboardingStore.getState().setRun(true);
  };

  return (
    <div className={classNames(globalStyles.root, darkMode ? styles.dark : styles.light)}>
      <MuiThemeProvider theme={debuggerTheme}>
        <Joyride
          onEvent={handleJoyrideCallback}
          continuous
          run={run}
          scrollToFirstStep
          stepIndex={stepIndex}
          steps={steps}
          options={{
            showProgress: true,
            primaryColor: '#6955c8',
            buttons: ['back', 'close', 'primary', 'skip'],
            zIndex: 10000,
            skipScroll: true,
            spotlightPadding: 15,
          }}
        />
        <div className={styles.layout}>
          <div className={classNames(styles.pane, styles.nav)}>
            <DevelopmentModeNavbar onButtonClick={handleClickStart} />
          </div>
          <MobilePaneNav
            active={active}
            onSelect={(id) => dispatch({ type: 'select', pane: id })}
          />
          <div
            className={classNames('Onboarding-sidebar', styles.pane, styles.files)}
            data-inactive={active !== 'files'}
            style={{ overflowY: 'scroll' }}
          >
            <div className={styles.icon}>
              <FileManager onOpenFile={() => dispatch({ type: 'openFile' })} />
            </div>
            <div
              style={{
                fontSize: 'small',
                marginTop: '1.6rem',
                color: 'rgb(85, 85, 85)',
              }}
            />
          </div>
          <div
            className={classNames('Onboarding-codeEditor', styles.editor)}
            data-inactive={active !== 'code'}
          >
            {saveStatus === 'failed' ? (
              <div className={styles.saveWarning} role="alert">
                Couldn’t save to this browser. Copy your code before leaving.
              </div>
            ) : (
              <div className={styles.fileName}>
                {file ? `Editing ${file}` : 'Select a file from Files'}
              </div>
            )}
            <DynamicTabs direction="vertical" minHeightRatio={[0.1, 0.2]} initialSize="100%">
              <CodeEditor />
              <Console scrollToBottom={scrollToBottom} />
            </DynamicTabs>
          </div>
          <div
            className={classNames('Onboarding-inspectionMenu', styles.pane, styles.inspector)}
            data-inactive={active !== 'variables'}
          >
            <Tabs value={uiState.currFocusedTab} onValueChange={updateCurrFocusedTab}>
              <Tab label="Configure">
                <div
                  className={classNames('Onboarding-configureMenu', styles.pane)}
                  style={{ overflow: 'scroll' }}
                >
                  <Configuration />
                </div>
              </Tab>
              <Tab label="Inspect">
                <StackInspector />
              </Tab>
            </Tabs>
          </div>
          <div
            className={classNames('Onboarding-visualiserBox', styles.pane, styles.visualiser)}
            data-inactive={active !== 'diagram'}
          >
            <VisualizerMain />
          </div>
          <div className={classNames(styles.pane, styles.timeline)}>
            <Controls />
          </div>
        </div>
      </MuiThemeProvider>
    </div>
  );
};

const DevelopmentMode = () => (
  <CustomThemeProvider>
    <DevelopmentModeContent />
  </CustomThemeProvider>
);

export default DevelopmentMode;
