/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { Box, Text } from 'folds';
import React, { ReactNode } from 'react';
import classNames from 'classnames';
import * as patternsCSS from '../../styles/Patterns.css';
import * as css from './SplashScreen.css';
import CeleriumSVG from '../../../../public/res/svg/celerium.svg';

type SplashScreenProps = {
  footer?: ReactNode;
  children?: ReactNode;
};
export function SplashScreen({ footer, children }: SplashScreenProps) {
  return (
    <Box
      className={classNames(css.SplashScreen, patternsCSS.BackgroundDotPattern)}
      direction="Column"
    >
      {children || (
        <Box grow="Yes" direction="Column" alignItems="Center" justifyContent="Center" gap="400">
          <img className={css.SplashLogo} src={CeleriumSVG} alt="Celerium Logo" />
          <Text size="H2" align="Center">
            Celerium
          </Text>
        </Box>
      )}
      <Box
        className={css.SplashScreenFooter}
        shrink="No"
        alignItems="Center"
        justifyContent="Center"
      >
        {footer}
      </Box>
    </Box>
  );
}
