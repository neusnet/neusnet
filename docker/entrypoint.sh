#!/bin/bash
# Set the prompt color based on the environment variable
if [ -n "$TERM_COLOR" ]; then
    echo "export PS1='\[${TERM_COLOR}\]\u@\h\[\e[m\]:\[\e[37m\]\w\[\e[m\]\\$ '" >> ~/.bashrc
fi

# Execute the original command (neus dev ...)
exec "$@"