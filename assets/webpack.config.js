const path = require('path');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');
const MinimizerPlugin = require('minimizer-webpack-plugin');
const CopyWebpackPlugin = require('copy-webpack-plugin');

module.exports = (env, options) => {
  const devMode = options.mode !== 'production';

  return {
    entry: {
      'app': ['./js/app.js']
    },
    output: {
      path: path.resolve(__dirname, '../priv/static/js'),
      filename: '[name].js',
      publicPath: '/js/'
    },
    module: {
      rules: [
        {
          test: /\.js$/,
          exclude: /node_modules/,
          use: {
            loader: 'babel-loader'
          }
        },
        {
          test: /\.[s]?css$/,
          use: [
            MiniCssExtractPlugin.loader,
            {
              loader: 'css-loader',
              options: {
                // CopyWebpackPlugin publishes these assets at their public URLs.
                url: url => !url.startsWith('/images/ui/') && !url.startsWith('/images/landing/') && !url.startsWith('/images/emblems/') && !url.startsWith('/fonts/nunito/')
              }
            },
            'sass-loader',
          ],
        },
        {
          test: /\.(woff(2)?|ttf|eot|svg)(\?v=\d+\.\d+\.\d+)?$/,
          use: [{
              loader: 'file-loader',
              options: {
                name: '[name].[ext]',
                outputPath: '../fonts'
              }
          }]
        }
      ]
    },
    plugins: [
      new MiniCssExtractPlugin({ filename: '../css/app.css' }),
      new CopyWebpackPlugin({
        patterns: [
          { from: 'static/', to: '../' }
        ]
      })
    ],
    optimization: {
      minimizer: [
        '...',
        new MinimizerPlugin({
          test: /\.css(\?.*)?$/i,
          minify: {
            implementation: MinimizerPlugin.cssoMinify,
            // Keep the template and game rules in their original cascade order.
            options: { restructure: false }
          }
        })
      ]
    },
    devtool: devMode ? 'source-map' : undefined
  };
}
