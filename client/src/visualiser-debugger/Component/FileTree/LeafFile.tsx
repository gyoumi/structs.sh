import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import InsertDriveFileIcon from '@mui/icons-material/InsertDriveFile';
import { IFileFileNode } from './FS/IFileSystem';
import { useUserFsStateStore } from '../../Store/userFsStateStore';

export interface LeafFileParam {
  file: IFileFileNode;
  depth: number;
  onOpenFile?: () => void;
}

const LeafFile = ({ file, depth, onOpenFile }: LeafFileParam) => {
  const { currFocusFilePath, setFocusFilePath, setFocusDirPath } = useUserFsStateStore();
  const isHighlighted = currFocusFilePath === file.path;

  const indentStyle = {
    marginLeft: `${10 + depth * 12}px`,
    display: 'flex',
    alignItems: 'center',
    width: '100%',
    '@media (max-width: 860px)': {
      minHeight: '44px',
      width: 'auto',
      gap: '4px',
      overflowWrap: 'anywhere',
      cursor: 'pointer',
    },
    backgroundColor: isHighlighted ? '#AAAAAA80' : 'transparent',
    '&:hover': {
      backgroundColor: '#AAAAAA80',
    },
  };

  const handleFileClick = () => {
    setFocusFilePath(file.path);
    setFocusDirPath(file.parentPath);
    onOpenFile?.();
  };

  return (
    <Box sx={indentStyle} onClick={handleFileClick}>
      <InsertDriveFileIcon fontSize="small" style={{ fontSize: '12px' }} />
      <Typography
        variant="body2"
        sx={{ marginLeft: '5px', userSelect: 'none', fontSize: '0.85rem' }}
      >
        {file.name}
      </Typography>
    </Box>
  );
};

export default LeafFile;
