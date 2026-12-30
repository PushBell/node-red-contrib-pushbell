// eslint-disable-next-line func-names
module.exports = function (RED) {
  function pushbell(config) {
    RED.nodes.createNode(this, config);
    const node = this;

    // eslint-disable-next-line global-require
    const fetch = require('node-fetch');

    // const apiKey = config.apikey;
    const pushbellConfig = RED.nodes.getNode(config.config);

    async function createNotification(body) {
      node.status({
        fill: 'blue',
        shape: 'ring',
        text: 'sending',
      });

      if (pushbellConfig) {
        const result = await fetch('https://www.pushbell.info/api/createNotification', {
          method: 'POST',
          body: JSON.stringify({
            title: body.title,
            description: body.description,
          }),
          headers: {
            Authorization: pushbellConfig.apiKey,
            'Content-Type': 'application/json',
          },
          timeout: 30000,
        });

        const statusCode = result.status;
        const resultText = await result.text();

        node.status({
          fill: statusCode === 200 ? 'green' : 'red',
          shape: 'dot',
          text: `${statusCode} ${resultText}`,
        });
      } else {
        node.status({
          fill: 'red',
          shape: 'ring',
          text: 'Fill in API Key config',
        });
      }
    }

    // node-fetch quotes invalid header values in its error messages
    function withoutApiKey(text) {
      const apiKey = pushbellConfig && pushbellConfig.apiKey;
      return apiKey ? text.split(apiKey).join('***') : text;
    }

    node.on('input', async (msg, send, done) => {
      try {
        const { payload } = msg;
        if (!payload || typeof payload !== 'object') {
          throw new Error('msg.payload must be an object with title and description');
        }
        await createNotification(payload);
        done();
      } catch (error) {
        const message = withoutApiKey(String((error && error.message) || error));
        node.status({
          fill: 'red',
          shape: 'dot',
          text: message,
        });
        done(new Error(message));
      }
    });
  }

  RED.nodes.registerType('pushbell', pushbell);
};
