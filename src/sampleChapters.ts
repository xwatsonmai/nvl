import ch1Raw from '../examples/01_夜雨青萍.nvl?raw';
import ch2Raw from '../examples/02_古渡孤舟.nvl?raw';
import ch3Raw from '../examples/03_白塔回声.nvl?raw';
import ch4Raw from '../examples/04_The_Clockmaker_of_Whitechapel.nvl?raw';

export interface StudioFileEntry {
  id: string;
  name: string;
  content: string;
}

export const INITIAL_NVL_FILES: StudioFileEntry[] = [
  {
    id: 'ch-1',
    name: '01_夜雨青萍.nvl',
    content: ch1Raw,
  },
  {
    id: 'ch-2',
    name: '02_古渡孤舟.nvl',
    content: ch2Raw,
  },
  {
    id: 'ch-3',
    name: '03_白塔回声.nvl',
    content: ch3Raw,
  },
  {
    id: 'ch-4',
    name: '04_The_Clockmaker_of_Whitechapel.nvl',
    content: ch4Raw,
  },
];
